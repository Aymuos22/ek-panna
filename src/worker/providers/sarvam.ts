import { Fatal, NotCharged, Paused } from "../pipeline/errors.ts";
import { DUB_VOICES } from "../voices.ts";
import { mp3DurationMs } from "./mp3.ts";
import type { ChatPiece, Llm, LlmRequest, Media, Providers } from "./types.ts";

const API = "https://api.sarvam.ai";
type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/**
 * "none" turns thinking off. The docs say null does, but on /v2 null leaves it on (tried on 25 Dec 2026), and a model
 * that wants to think while held to JSON answers with blank templates.
 */
const EFFORT = "none";
const TEMPERATURE: Record<LlmRequest["task"], number> = { extract: 0.2, bible: 0.3, plan: 0.5, scene: 0.5, teaser: 0.6, cards: 0.6, cardcheck: 0.2, compare: 0.2, "chat profile": 0.2, "chat summary": 0.2 };

/**
 * Seen in the first live trial: inside JSON the model can write blank lines until maxTokens, all of it billed.
 * Asking for one line with the keys spelled out makes that rare, and the stop sequences make it cheap.
 */
const oneLine = (schema: object) =>
  `Answer with one JSON object on a single line, with no line breaks or spaces between its parts. Its keys, in this order: ${Object.keys((schema as { properties?: object }).properties ?? {}).join(", ")}.`;
const BLANK_LINES = ["\n\n", "\n \n", "\n  \n"];
const isJson = (text: string) => { try { JSON.parse(text); return true; } catch { return false; } };

/** Reads server-sent events. An event can be cut anywhere, also in the middle of a letter. */
export async function* chatPieces(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatPiece> {
  const reader = body.getReader(), decoder = new TextDecoder();
  let rest = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      const lines = (rest + (done ? `${decoder.decode()}\n` : decoder.decode(value, { stream: true }))).split("\n");
      rest = lines.pop()!;
      for (const line of lines) {
        const data = line.startsWith("data:") ? line.slice(5).trim() : "";
        if (!data || data === "[DONE]") continue;
        const { choices, usage, error } = JSON.parse(data) as { choices?: { delta?: { content?: string | null } }[]; usage?: { prompt_tokens: number; completion_tokens: number } | null; error?: { message?: string } };
        if (error) throw new Error(`Sarvam broke off: ${error.message?.slice(0, 200) ?? ""}`);
        const text = choices?.[0]?.delta?.content;
        if (text) yield { text };
        if (usage) yield { inputTokens: usage.prompt_tokens, outputTokens: usage.completion_tokens };
      }
      if (done) return;
    }
  } finally { reader.releaseLock(); }
}

type Problem = { code?: string; message?: string };
/** Parts of a scanned page that aren't the story, and pictures, which come back as a description. */
const FURNITURE = new Set(["header", "footer", "footnote", "page-number", "folio", "image", "image-caption", "photograph", "chart", "diagram", "advertisement"]);
type DubExport = { target_language: string; export_type: string; status: string; download_url?: string };
/** Content Studio writes Odia another way. */
const dubCode = (language: string) => (language === "od-IN" ? "or-IN" : language);
type ParseResult = { status: string; documents: { filename: string; pages: { page_num: number; blocks: { text: string; layout_tag: string; reading_order: number }[] }[] }[] };

/** Written from https://docs.sarvam.ai (read 25 Dec 2026). Nothing here retries: each unit of work is retried as a whole. */
export function sarvam(key: string, fetcher: Fetch = (u, i) => fetch(u, i)): Omit<Providers, "images" | "source" | "planner" | "talker"> {
  async function send(path: string, init: { method: string; headers?: Record<string, string>; body?: BodyInit }, timeoutMs = 240_000): Promise<Response> {
    const r = await fetcher(API + path, { ...init, headers: { "api-subscription-key": key, ...init.headers }, signal: AbortSignal.timeout(timeoutMs) });
    if (r.ok) return r;
    // Document AI puts code and message at the top, the others inside "error".
    const body = (await r.json().catch(() => ({}))) as Problem & { error?: Problem | boolean };
    const error = body.error && typeof body.error === "object" ? body.error : body;
    const message = `Sarvam ${path} answered ${r.status}: ${error.code ?? ""} ${error.message?.slice(0, 200) ?? ""}`.trim();
    if (r.status === 402 || error.code === "seat_budget_exhausted_error") throw new Paused("The Sarvam credits are used up", null);
    if (r.status === 429 || r.status === 503) throw new NotCharged(message); // busy: try again
    if (r.status >= 500) throw new Error(message); // may have been charged
    throw new Fatal(message); // 400, 403, 404, 413, 422: the same request can only fail again
  }
  const post = (path: string, body: unknown) => send(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const file = ({ data, contentType }: Media) => new Blob([data as Uint8Array<ArrayBuffer>], { type: contentType });

  /** Sarvam chat completions, also for the other models on Token Factory: POST https://api.sarvam.ai/v2/chat/completions */
  const chat = (model: string): Llm => ({
    async complete({ task, system, prompt, jsonSchema, maxTokens }) {
      const r = await post("/v2/chat/completions", {
        model, reasoning_effort: EFFORT, temperature: TEMPERATURE[task], max_tokens: maxTokens,
        messages: [{ role: "system", content: jsonSchema ? `${system} ${oneLine(jsonSchema)}` : system }, { role: "user", content: prompt }],
        ...(jsonSchema && { stop: BLANK_LINES, response_format: { type: "json_schema", json_schema: { name: task.replace(" ", "_"), strict: true, schema: jsonSchema } } }),
      });
      const j = await r.json<{ choices: { finish_reason: string; message: { content: string | null } }[]; usage: { prompt_tokens: number; completion_tokens: number } }>();
      const { finish_reason, message } = j.choices[0]!;
      return { text: message.content ?? "", inputTokens: j.usage.prompt_tokens, outputTokens: j.usage.completion_tokens, finished: finish_reason === "stop" && (jsonSchema ? isJson(message.content ?? "") : !!message.content?.trim()) }; // a broken answer must not be cached
    },
  });
  return {
    llm: chat("sarvam-105b"),
    /** Sarvam Token Factory: DeepSeek, run by Sarvam. */
    second: chat("deepseekv4.1-flash-1214"),
    /** Sarvam Mayura, text translation: POST https://api.sarvam.ai/translate */
    translator: {
      async translate({ text, from, to, speakerGender, mode }) {
        const r = await post("/translate", { model: "mayura:v1", input: text, source_language_code: from, target_language_code: to, speaker_gender: speakerGender === "male" ? "Male" : "Female", mode });
        return (await r.json<{ translated_text: string }>()).translated_text;
      },
    },
    /** Sarvam Bulbul, text to speech: POST https://api.sarvam.ai/text-to-speech/stream */
    tts: {
      // The stream endpoint sends plain audio. The other one sends base64, which costs time to decode.
      async speak(text, language, voice) {
        const r = await post("/text-to-speech/stream", { model: "bulbul:v4-flash", text, language_code: language, speaker: voice, output_audio_codec: "mp3", output_audio_bitrate: "64k", speech_sample_rate: 24_000 });
        const data = new Uint8Array(await r.arrayBuffer()), durationMs = mp3DurationMs(data);
        if (durationMs < 300) throw new Error(`Sarvam sent ${data.length} bytes that don't play as audio`);
        return { data, contentType: "audio/mpeg", durationMs };
      },
    },
    /** Sarvam Saaras, speech to text: POST https://api.sarvam.ai/speech-to-text */
    listener: {
      async listen({ audio, language }) {
        const form = new FormData();
        form.append("file", file(audio), "part.mp3");
        // verbatim keeps numbers as they are spoken, which is how our text writes them.
        for (const [k, v] of Object.entries({ model: "saaras:v4", mode: "verbatim", language_code: language, timestamp_granularity: "word" })) form.append(k, v);
        const { words } = await (await send("/speech-to-text", { method: "POST", body: form })).json<{ words?: { text: string; start: number | null; end: number | null }[] }>();
        return (words ?? []).flatMap(({ text, start, end }) => (start === null || end === null ? [] : [{ text, startMs: Math.round(start * 1_000), endMs: Math.round(end * 1_000) }]));
      },
    },
    /** Sarvam Dictate: POST https://api.sarvam.ai/v2/dictate */
    dictation: {
      // The language is left out, so people can speak whichever they like.
      async write(audio) {
        const form = new FormData();
        form.append("file", file(audio), "spoken");
        const { text, degraded, usage } = await (await send("/v2/dictate", { method: "POST", body: form }, 45_000)).json<{ text: string; degraded: string | null; usage: { audio_duration_s: number } }>();
        return { text, seconds: degraded ? 0 : usage.audio_duration_s }; // without the finishing step the plain transcript is free
      },
    },
    /** Sarvam Token Factory, embeddings: POST https://api.sarvam.ai/v2/embeddings */
    embedder: {
      async embed(texts, as) {
        // These beginnings are part of how the model was trained; without them it finds less.
        const input = texts.map(t => (as === "passage" ? `title: none | text: ${t}` : `task: search result | query: ${t}`));
        const { data, usage } = await (await post("/v2/embeddings", { model: "embeddinggemma-2", input, encoding_format: "base64" })).json<{ data: { index: number; embedding: string }[]; usage: { prompt_tokens: number } }>();
        const vectors = data.toSorted((a, b) => a.index - b.index).map(d => new Float32Array(Uint8Array.from(atob(d.embedding), c => c.charCodeAt(0)).buffer));
        if (vectors.length !== texts.length || vectors.some(v => v.length !== 768)) throw new Error("Sarvam sent vectors that don't fit the texts");
        return { vectors, inputTokens: usage.prompt_tokens };
      },
    },
    /** "Talk to the author", streamed: POST https://api.sarvam.ai/v2/chat/completions */
    chatter: {
      async reply({ system, messages, maxTokens }) {
        const r = await post("/v2/chat/completions", { model: "sarvam-105b", reasoning_effort: EFFORT, temperature: 0.5, max_tokens: maxTokens, stream: true, messages: [{ role: "system", content: system }, ...messages] });
        if (!r.body) throw new Error("Sarvam sent no answer");
        return chatPieces(r.body);
      },
    },
    /** Sarvam Prism, the Decisions API: POST https://api.sarvam.ai/v2/systemone */
    decider: {
      async decide({ state, questions }) {
        const r = await post("/v2/systemone", { model: "sarvam-prism", state, questions: Object.fromEntries(Object.entries(questions).map(([id, instructions]) => [id, { type: "noul", instructions }])) });
        const { answers, usage } = await r.json<{ answers: Record<string, { noul: number }>; usage: { input_tokens: number } }>();
        return { yes: Object.fromEntries(Object.entries(answers).map(([id, a]) => [id, a.noul])), inputTokens: usage.input_tokens };
      },
    },
    /** Sarvam Content Studio, the Dubbing API: POST https://api.sarvam.ai/dubbing/jobs */
    dubber: {
      async start({ audio, from, to, gender, name }) {
        const { data } = await (await post("/dubbing/jobs", {
          src_lang: dubCode(from), target_langs: [dubCode(to)], export_options: ["audio", "srt"], job_name: name,
          voice_cloning: false, voice_id: DUB_VOICES[gender], num_speakers: 1, editor_flow: false, register: "classic-colloquial",
        })).json<{ data: { job_id: string; upload_url: string | null; voice_cloning: boolean } }>();
        if (data.voice_cloning !== false) throw new Fatal("Sarvam would clone the voice, which we never do"); // nothing has started, so nothing is paid
        if (!data.upload_url?.startsWith("https://")) throw new Error("Sarvam gave no address for the recording");
        // The address is signed. Our key stays out of it.
        const sent = await fetcher(data.upload_url, { method: "PUT", headers: { "content-type": audio.contentType, "x-ms-blob-type": "BlockBlob" }, body: audio.data as Uint8Array<ArrayBuffer>, signal: AbortSignal.timeout(60_000) });
        if (!sent.ok) throw new NotCharged(`The recording could not be sent: ${sent.status}`);
        await post(`/dubbing/jobs/${data.job_id}/start`, {});
        return data.job_id;
      },
      async result(job, language) {
        const { data } = await (await send(`/dubbing/jobs/${job}/live-status`, { method: "GET" })).json<{ data: { status: string; error_message: string | null } }>();
        if (["not_started", "queued", "in_progress"].includes(data.status)) return null;
        if (data.status !== "completed") throw new Fatal(`The dub ended as ${data.status}: ${data.error_message?.slice(0, 200) ?? ""}`);
        const { data: { exports } } = await (await send(`/dubbing/jobs/${job}/export-status?limit=20`, { method: "GET" })).json<{ data: { exports: DubExport[] } }>();
        const fetched = async (type: string) => {
          const e = exports.find(x => x.export_type === type && x.target_language === dubCode(language));
          if (e?.status === "failed") throw new Fatal(`Sarvam could not export the ${type}`);
          if (e?.status !== "completed" || !e.download_url?.startsWith("https://")) return null;
          const r = await fetcher(e.download_url, { method: "GET", signal: AbortSignal.timeout(60_000) });
          if (!r.ok) throw new Error(`The ${type} of the dub answered ${r.status}`);
          return r;
        };
        const audio = await fetched("audio"), srt = audio && await fetched("srt");
        return audio && srt ? { audio: { data: new Uint8Array(await audio.arrayBuffer()), contentType: "audio/wav" }, srt: await srt.text() } : null;
      },
    },
    /** Sarvam Vision (sarvam-vision-v1, the default) through Document AI: POST https://api.sarvam.ai/doc-ai/v1/job/parse */
    reader: {
      async start(pages, language, id) {
        const form = new FormData();
        // The results come back under these names, so they carry the order.
        for (const [i, p] of pages.entries()) form.append("file", file(p), `${String(i + 1).padStart(3, "0")}.${p.contentType === "image/png" ? "png" : "jpg"}`);
        for (const [k, v] of Object.entries({ language, output_format: "json", content_type: "printed" })) form.append(k, v);
        return (await (await send("/doc-ai/v1/job/parse", { method: "POST", headers: { "idempotency-key": id }, body: form })).json<{ job_id: string }>()).job_id;
      },
      async result(job) {
        const { status } = await (await send(`/doc-ai/v1/job/${job}/status`, { method: "GET" })).json<{ status: string }>();
        if (status === "pending" || status === "running") return null;
        if (status !== "completed") throw new Fatal(`Document AI could not read every page (${status})`);
        const { documents } = await (await send(`/doc-ai/v1/job/${job}/results`, { method: "GET" })).json<ParseResult>();
        return documents.toSorted((a, b) => (a.filename < b.filename ? -1 : 1)).flatMap(d => d.pages.toSorted((a, b) => a.page_num - b.page_num).map(p =>
          p.blocks.filter(b => !FURNITURE.has(b.layout_tag)).sort((a, b) => a.reading_order - b.reading_order).map(b => b.text.trim()).filter(Boolean).join("\n")));
      },
    },
  };
}
