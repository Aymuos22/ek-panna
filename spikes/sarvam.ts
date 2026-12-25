// One LLM call, one translation, TTS in Hindi and Bengali. Mock unless MODE=live.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LIVE, OUT, cache, chunk, ledger, secret } from "./lib.ts";

const API = "https://api.sarvam.ai";
const RATE = { in: 10 / 1e6, out: 25 / 1e6, tts: 2 / 1000, translate: 2 / 1000 }; // INR excl. GST, 25 Dec 2026
const MAX_OUT = 6000;

async function post(path: string, body: unknown): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(API + path, {
      method: "POST",
      headers: { "api-subscription-key": secret("SARVAM_API_KEY"), "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    if (r.ok) return r;
    const msg = `${path} ${r.status}: ${(await r.text()).slice(0, 400)}`;
    if (![429, 500, 502, 503].includes(r.status) || attempt === 2) throw new Error(msg);
    await new Promise(res => setTimeout(res, 2000 * 2 ** attempt));
  }
}

type Bible = { events: string[]; characters: { name: string; role: string }[]; narration: string };
const str = { type: "string" };
const schema = {
  type: "object", additionalProperties: false, required: ["events", "characters", "narration"],
  properties: {
    events: { type: "array", items: str },
    characters: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "role"], properties: { name: str, role: str } } },
    narration: str,
  },
};
const passage = readFileSync(join(import.meta.dirname, "input/godaan-1.txt"), "utf8");
const chat = {
  model: "sarvam-105b", reasoning_effort: (process.env.EFFORT ?? "low") === "none" ? null : process.env.EFFORT ?? "low", max_tokens: MAX_OUT, temperature: 0.3,
  messages: [
    { role: "system", content: "Use only the supplied passage. Add no fact, quote or biography that is not in it. Write in simple Hindi, in Devanagari. Answer with one JSON object on a single line, with no line breaks or spaces between its parts." },
    { role: "user", content: `From this passage list the main events in order and the characters with their role. Then write 'narration': 400 to 500 characters of spoken Hindi in which the author, in the first person, tells a listener how this story opens.\n\n<passage>\n${passage}\n</passage>\n\nThe JSON object has exactly these keys, in this order: "events" (list of strings), "characters" (list of {"name","role"}), "narration" (string).` },
  ],
  stop: ["\n\n", "\n \n", "\n  \n"], // sarvam-105b can write blank lines inside JSON until max_tokens
  response_format: { type: "json_schema", json_schema: { name: "story", strict: true, schema } },
};

async function llm(): Promise<{ bible: Bible; usage: any }> {
  const raw = await cache.get("llm", chat, async () => {
    const hold = ledger.reserve("llm sarvam-105b", "inr", passage.length * RATE.in + MAX_OUT * RATE.out);
    if (!LIVE) return Buffer.from(JSON.stringify({ usage: { prompt_tokens: 4000, completion_tokens: 900 }, choices: [{ message: { content: JSON.stringify({ events: ["mock"], characters: [{ name: "होरी", role: "किसान" }], narration: "मैं आपको होरी की कहानी सुनाता हूँ। ".repeat(12) }) } }] }));
    const j: any = await (await post("/v2/chat/completions", chat)).json();
    hold.settle(j.usage.prompt_tokens * RATE.in + j.usage.completion_tokens * RATE.out);
    writeFileSync(join(OUT, `llm-raw-${Date.now()}.json`), JSON.stringify(j, null, 1)); // kept even when cut off: it was paid for
    if (j.choices[0].finish_reason !== "stop") throw new Error("LLM stopped early: " + j.choices[0].finish_reason);
    return Buffer.from(JSON.stringify(j));
  });
  const j = JSON.parse(raw.toString());
  return { bible: JSON.parse(j.choices[0].message.content), usage: j.usage };
}

async function translate(text: string, target: string): Promise<string> {
  const parts = await Promise.all(chunk(text, 1000).map(input => {
    const body = { input, source_language_code: "hi-IN", target_language_code: target, model: "mayura:v1", mode: "classic-colloquial", speaker_gender: "Male" };
    return cache.get("translate", body, async () => {
      ledger.reserve("translate " + target, "inr", input.length * RATE.translate);
      if (!LIVE) return Buffer.from("আমি আপনাদের হোরির গল্প শোনাচ্ছি। ".repeat(12));
      return Buffer.from(((await (await post("/translate", body)).json()) as any).translated_text);
    });
  }));
  return parts.map(String).join(" ");
}

async function speak(text: string, language_code: string, speaker: string) {
  const body = { text, language_code, speaker, model: "bulbul:v4-flash", output_audio_codec: "mp3", output_audio_bitrate: "64k", speech_sample_rate: 24000 };
  const t0 = Date.now();
  const mp3 = await cache.get("tts", body, async () => {
    ledger.reserve(`tts ${speaker}`, "inr", text.length * RATE.tts);
    if (!LIVE) return Buffer.from("mock mp3 " + speaker);
    return Buffer.from(await (await post("/text-to-speech/stream", body)).arrayBuffer());
  });
  writeFileSync(join(OUT, `${language_code}-${speaker}.mp3`), mp3);
  return { speaker, chars: text.length, bytes: mp3.length, ms: Date.now() - t0 };
}

const est = passage.length * RATE.in + 2000 * RATE.out + 500 * RATE.translate + (2 * 500 + 3 * 220) * RATE.tts;
console.log(`mode=${LIVE ? "LIVE" : "mock"} estimate=₹${est.toFixed(2)} used=₹${ledger.total("inr").toFixed(2)} cap=₹${ledger.caps.inr}`);
const { bible, usage } = await llm();
const bn = await translate(bible.narration, "bn-IN");
const short = (t: string) => chunk(t, 220)[0];
const audio = await Promise.all([
  speak(bible.narration, "hi-IN", "shubh_hi_stories_dramatic"),
  speak(short(bible.narration), "hi-IN", "ratan_hi_documentary"),
  speak(short(bible.narration), "hi-IN", "ratan_hi_latenight_warm"),
  speak(bn, "bn-IN", "bimal_bn_suspense"),
  speak(short(bn), "bn-IN", "arnab_bn_conversation"),
]);
writeFileSync(join(OUT, "text.json"), JSON.stringify({ passageChars: passage.length, usage, bible, bn }, null, 2));
console.table(audio);
console.log(`tokens in/out ${usage.prompt_tokens}/${usage.completion_tokens}; cache hits ${cache.hits}; spent so far ₹${ledger.total("inr").toFixed(3)}`);
