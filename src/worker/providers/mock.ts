import godaanHtml from "../fixtures/godaan-1.html?raw";
import * as godaan from "../fixtures/godaan.ts";
import { translateSample } from "../fixtures/godaan-translations.ts";
import essay from "../fixtures/premchand-essay.txt?raw";
import nirmalaHtml from "../fixtures/nirmala-1.html?raw";
import * as nirmala from "../fixtures/nirmala.ts";
import { NIRMALA } from "../fixtures/samples.ts";
import { Fatal } from "../pipeline/errors.ts";
import { cleanWikisource } from "../sources.ts";
import { subtitles } from "../pipeline/text.ts";
import { sampleJudge, sampleProfile, sampleReply, sampleVector } from "./mock-chat.ts";
import { drawPlaceholder } from "./mock-image.ts";
import type { LlmRequest, PlanRequest, Providers, Word } from "./types.ts";

const RATE = 8000, CHARS_PER_SECOND = 15;

/** Soft tone that pulses on letters and rests on spaces, so lip movement and timing can be tested. */
function hum(text: string): { data: Uint8Array; durationMs: number } {
  const perChar = Math.round(RATE / CHARS_PER_SECOND), size = Math.max(RATE, text.length * perChar);
  const data = new Uint8Array(44 + size).fill(128); // 128 is silence in 8-bit PCM
  const v = new DataView(data.buffer);
  const ascii = (at: number, s: string) => { for (let i = 0; i < s.length; i++) data[at + i] = s.charCodeAt(i); };
  ascii(0, "RIFF"); v.setUint32(4, 36 + size, true); ascii(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  ascii(36, "data"); v.setUint32(40, size, true);
  const pulse = Uint8Array.from({ length: perChar }, (_, i) =>
    128 + Math.round(22 * Math.sin((Math.PI * i) / perChar) * Math.sin((2 * Math.PI * 165 * i) / RATE)));
  for (let c = 0; c < text.length; c++) if (!/[\s।,.!?-]/.test(text[c]!)) data.set(pulse, 44 + c * perChar);
  return { data, durationMs: Math.round((size / RATE) * 1000) };
}

const TEXTS: Record<string, string> = { godaan: godaanHtml, [NIRMALA]: nirmalaHtml };
/** The hand-written text for a scene or teaser. A rewrite gets one more sentence, so that a change can be seen. */
function tell({ task, prompt }: LlmRequest): string {
  if (task === "chat summary") return "The reader talked about Hori and his cow.";
  const all = [godaan, nirmala].map(b => b.script);
  const text = task === "teaser" ? all.find(b => prompt.includes(b.scenes[0]!.narration))?.teaser[0]!.narration
    : all.flatMap(b => b.scenes).find(x => prompt.includes(`Scene title: ${x.title}`))?.narration;
  if (!text) throw new Fatal("No sample text for this scene");
  return prompt.includes("Write it again with this change") ? `${text} ${ADDED}` : text;
}
function answer({ task, prompt }: LlmRequest): unknown {
  const words = prompt.replace(/\s+/g, " ");
  // The prompt itself shows which sample book it is about: the passage has the quotes, later steps have the events.
  const story = nirmala.events.some(e => words.includes(e.quote.normalize("NFC")) || words.includes(e.text)) ? nirmala : godaan;
  switch (task) {
    case "extract": return { events: story.events.filter(e => words.includes(e.quote.normalize("NFC"))), characters: story.characters };
    case "bible": return story.bible;
    case "plan": return { title: story.script.title, moments: story.script.scenes.map(x => ({ eventId: x.eventIds[0], title: x.title, visual: x.visual })) };
    case "cards": return { cards: story.cards };
    case "cardcheck": return { problems: [] };
    case "chat profile": return sampleProfile(prompt);
  }
}

/** What a rewrite adds in the sample version. It isn't in any book, so the sample checks find it. */
const ADDED = "यह नमूने का बदला हुआ रूप है।";
/** When each word is heard: hum() gives every character the same time. */
const wordsOf = (text: string, fromMs: number, durationMs: number): Word[] => [...text.matchAll(/\S+/g)]
  .map(m => ({ text: m[0], startMs: Math.round((m.index * 1_000) / CHARS_PER_SECOND) - fromMs, endMs: Math.round(((m.index + m[0].length) * 1_000) / CHARS_PER_SECOND) - fromMs }))
  .filter(w => w.startMs >= 0 && w.startMs < durationMs);

/** Question cards serve as the day's questions. Only days whose chapters are in the sample text can have one. */
function planOf({ language, days, chapters }: PlanRequest): unknown {
  const known = chapters.flatMap(x => x.events);
  const asked = [godaan, nirmala].flatMap(b => b.cards.flatMap(c => {
    const texts: (string | undefined)[] = c.eventIds.map(id => b.events[Number(id.slice(1)) - 1]?.text), event = known.find(e => texts.includes(e.text));
    return event ? [{ eventId: event.id, question: language === "hi-IN" ? c.question : translateSample(c.question, language) }] : [];
  }));
  return { days: Array.from({ length: days }, (_, i) => ({ lastChapter: Math.round(((i + 1) * chapters.length) / days), eventId: asked[i]?.eventId ?? "", question: asked[i]?.question ?? "" })) };
}

/** Deterministic, offline and free. delayMs makes progress and interruptions visible. */
export function mockProviders(delayMs = 0): Providers {
  const wait = () => (delayMs ? new Promise<void>(r => setTimeout(r, delayMs)) : undefined);
  const known = (bookId: string) => { if (!TEXTS[bookId]) throw new Fatal(`No sample text for "${bookId}"`); };
  return {
    llm: {
      async complete(request) {
        await wait();
        const text = request.jsonSchema ? JSON.stringify(answer(request)) : tell(request);
        return { text, inputTokens: Math.ceil(request.prompt.length / 3), outputTokens: Math.ceil(text.length / 3) };
      },
    },
    second: {
      async complete({ prompt }) {
        await wait();
        const book = /<book>\s*(\S+(?:\s+\S+){3,8})/.exec(prompt)?.[1] ?? "";
        const text = JSON.stringify({ mistakes: prompt.includes(ADDED) ? [{ retelling: ADDED, book, why: "The book begins in another way.", contradicted: true }] : [] });
        return { text, inputTokens: Math.ceil(prompt.length / 3), outputTokens: Math.ceil(text.length / 3) };
      },
    },
    decider: {
      async decide({ state, questions }) {
        await wait();
        const about = state.message ? sampleJudge(state.message) : {};
        return { yes: Object.fromEntries(Object.keys(questions).map(id => [id, about[id] ?? 0.1])), inputTokens: Math.ceil(JSON.stringify(questions).length / 3) };
      },
    },
    listener: { async listen({ audio, sample }) { await wait(); return wordsOf(sample.text, sample.fromMs, ((audio.data.length - 44) / RATE) * 1_000); } },
    // A sample "scan" is the page's text as bytes, so reading it needs no real picture.
    reader: {
      async start(pages) { await wait(); return JSON.stringify(pages.map(p => new TextDecoder().decode(p.data))); },
      async result(job) { return JSON.parse(job) as string[]; },
    },
    dubber: {
      async start({ to, sample }) { await wait(); return JSON.stringify(sample.map(t => translateSample(t, to)).join(" ")); },
      async result(job) {
        const text = JSON.parse(job) as string, { data, durationMs } = hum(text), stamp = (ms: number) => new Date(ms).toISOString().slice(11, 23).replace(".", ",");
        return { audio: { data, contentType: "audio/wav" }, srt: subtitles(text, durationMs).map((s, i) => `${i + 1}\n${stamp(s.startMs)} --> ${stamp(s.endMs)}\n${s.text}\n`).join("\n") };
      },
    },
    embedder: { async embed(texts) { await wait(); return { vectors: texts.map(sampleVector), inputTokens: Math.ceil(texts.join("").length / 3) }; } },
    chatter: { async reply(request) { await wait(); return sampleReply(request, wait); } },
    dictation: { async write() { await wait(); return { text: "Sample text. On the live site your own words appear here.", seconds: 5 }; } },
    talker: { async open() { await wait(); return null; } },
    planner: {
      async start(request) { await wait(); return JSON.stringify(planOf(request)); },
      async result(job) { return JSON.parse(job); },
    },
    translator: { async translate({ text, to }) { await wait(); return translateSample(text, to); } },
    tts: { async speak(text) { await wait(); return { ...hum(text), contentType: "audio/wav" }; } },
    images: {
      async generate({ prompt, width, height }) {
        await wait();
        return { data: new TextEncoder().encode(drawPlaceholder(prompt, width, height)), contentType: "image/svg+xml" };
      },
    },
    source: {
      async pages(bookId) { known(bookId); return [{ id: "1", chars: 16_000 }]; },
      async text(bookId) { known(bookId); return cleanWikisource(TEXTS[bookId]!).text; },
      async work(authorId) { if (authorId !== "premchand") throw new Fatal(`No sample essay by "${authorId}"`); return essay; },
      async scan() { throw new Fatal("The sample books have no scans"); },
    },
  };
}
