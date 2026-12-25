import { Fatal, NotCharged, Paused } from "../pipeline/errors.ts";
import { mp3DurationMs } from "./mp3.ts";
import type { LlmRequest, Providers } from "./types.ts";

const API = "https://api.sarvam.ai";
type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/**
 * "none" turns thinking off. The docs say null does, but on /v2 null leaves it on (tried on 25 Dec 2026), and a model
 * that wants to think while held to JSON answers with blank templates.
 */
const EFFORT = "none";
const TEMPERATURE: Record<LlmRequest["task"], number> = { extract: 0.2, bible: 0.3, plan: 0.5, scene: 0.5, teaser: 0.6, cards: 0.6, cardcheck: 0.2 };

/**
 * Seen in the first live trial: inside JSON the model can write blank lines until maxTokens, all of it billed.
 * Asking for one line with the keys spelled out makes that rare, and the stop sequences make it cheap.
 */
const oneLine = (schema: object) =>
  `Answer with one JSON object on a single line, with no line breaks or spaces between its parts. Its keys, in this order: ${Object.keys((schema as { properties?: object }).properties ?? {}).join(", ")}.`;
const BLANK_LINES = ["\n\n", "\n \n", "\n  \n"];
const isJson = (text: string) => { try { JSON.parse(text); return true; } catch { return false; } };

/** Written from https://docs.sarvam.ai (read 25 Dec 2026). Nothing here retries: each unit of work is retried as a whole. */
export function sarvam(key: string, fetcher: Fetch = (u, i) => fetch(u, i)): Pick<Providers, "llm" | "translator" | "tts"> {
  async function post(path: string, body: unknown): Promise<Response> {
    const r = await fetcher(API + path, {
      method: "POST", headers: { "api-subscription-key": key, "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(240_000),
    });
    if (r.ok) return r;
    const { error } = (await r.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
    const message = `Sarvam ${path} answered ${r.status}: ${error?.code ?? ""} ${error?.message?.slice(0, 200) ?? ""}`.trim();
    if (r.status === 402 || error?.code === "seat_budget_exhausted_error") throw new Paused("The Sarvam credits are used up", null);
    if (r.status === 429 || r.status === 503) throw new NotCharged(message); // busy: try again
    if (r.status >= 500) throw new Error(message); // may have been charged
    throw new Fatal(message); // 400, 403, 404, 413, 422: the same request can only fail again
  }
  return {
    llm: {
      async complete({ task, system, prompt, jsonSchema, maxTokens }) {
        const r = await post("/v2/chat/completions", {
          model: "sarvam-105b", reasoning_effort: EFFORT, temperature: TEMPERATURE[task], max_tokens: maxTokens,
          messages: [{ role: "system", content: jsonSchema ? `${system} ${oneLine(jsonSchema)}` : system }, { role: "user", content: prompt }],
          ...(jsonSchema && { stop: BLANK_LINES, response_format: { type: "json_schema", json_schema: { name: task, strict: true, schema: jsonSchema } } }),
        });
        const j = await r.json<{ choices: { finish_reason: string; message: { content: string | null } }[]; usage: { prompt_tokens: number; completion_tokens: number } }>();
        const { finish_reason, message } = j.choices[0]!;
        return { text: message.content ?? "", inputTokens: j.usage.prompt_tokens, outputTokens: j.usage.completion_tokens, finished: finish_reason === "stop" && (jsonSchema ? isJson(message.content ?? "") : !!message.content?.trim()) }; // a broken answer must not be cached
      },
    },
    translator: {
      async translate({ text, from, to, speakerGender, mode }) {
        const r = await post("/translate", { model: "mayura:v1", input: text, source_language_code: from, target_language_code: to, speaker_gender: speakerGender === "male" ? "Male" : "Female", mode });
        return (await r.json<{ translated_text: string }>()).translated_text;
      },
    },
    tts: {
      // The stream endpoint sends plain audio. The other one sends base64, which costs time to decode.
      async speak(text, language, voice) {
        const r = await post("/text-to-speech/stream", { model: "bulbul:v4-flash", text, language_code: language, speaker: voice, output_audio_codec: "mp3", output_audio_bitrate: "64k", speech_sample_rate: 24_000 });
        const data = new Uint8Array(await r.arrayBuffer()), durationMs = mp3DurationMs(data);
        if (durationMs < 300) throw new Error(`Sarvam sent ${data.length} bytes that don't play as audio`);
        return { data, contentType: "audio/mpeg", durationMs };
      },
    },
  };
}
