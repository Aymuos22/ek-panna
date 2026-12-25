import { introspectWorkflow } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIMITS, LLM_PRICE_UNTIL, PRICES, estimateRun } from "../src/worker/config.ts";
import app from "../src/worker/index.ts";
import { Fatal, NotCharged, Paused } from "../src/worker/pipeline/errors.ts";
import { createStudio } from "../src/worker/pipeline/studio.ts";
import { type Runner, flux } from "../src/worker/providers/flux.ts";
import { mockProviders } from "../src/worker/providers/mock.ts";
import { mp3DurationMs } from "../src/worker/providers/mp3.ts";
import { sarvam } from "../src/worker/providers/sarvam.ts";
import type { LlmRequest, Providers } from "../src/worker/providers/types.ts";
import { findQuotes } from "../src/worker/quotes.ts";
import { startStory } from "../src/worker/stories.ts";
import { MemoryFileStore } from "../src/worker/storage.ts";
import { runSeed } from "./setup.ts";

// No test here reaches the network: every answer is shaped like the ones in Sarvam's and Cloudflare's docs.
const ask: LlmRequest = { task: "plan", system: "rules", prompt: "पाठ", jsonSchema: { type: "object" }, maxTokens: 1_000, variant: 3 };
const reply = (content: string | null, finish_reason = "stop") => Response.json({ choices: [{ finish_reason, message: { content } }], usage: { prompt_tokens: 1_000, completion_tokens: 200 } });
const failure = (status: number, code = "x") => Response.json({ error: { code, message: "why" } }, { status });
const answering = (...answers: (() => Response)[]) => vi.fn(async (_url: string, _init: RequestInit) => (answers.length > 1 ? answers.shift()! : answers[0]!)());
const sent = (f: ReturnType<typeof answering>, n = 0) => ({ url: f.mock.calls[n]![0], headers: f.mock.calls[n]![1].headers as Record<string, string>, body: JSON.parse(f.mock.calls[n]![1].body as string) });
/** A real MPEG-2 Layer III frame header at 24 kHz and 64 kbps, then silence. Each frame plays for 24 ms. */
const mp3 = (frames: number, id3 = 0) => {
  const d = new Uint8Array(id3 + frames * 192);
  if (id3) d.set([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, id3 - 10]);
  for (let i = 0; i < frames; i++) d.set([0xff, 0xf3, 0x84, 0xc4], id3 + i * 192);
  return d;
};
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

beforeEach(async () => {
  await env.DB.batch(["notifications", "requests", "passages", "flashcards", "jobs", "scenes", "usage", "provider_cache", "stories"].map(t => env.DB.prepare(`DELETE FROM ${t}`)));
  await runSeed();
  await env.DB.prepare("INSERT INTO stories (id, book_id, language) VALUES ('s', 'godaan', 'ta-IN')").run();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const spent = () => env.DB.prepare("SELECT coalesce(sum(amount), 0) AS n FROM usage").first<number>("n");
const live = (p: Partial<Providers>) => createStudio({ db: env.DB, files: new MemoryFileStore(), providers: { ...mockProviders(), ...p }, mode: "live", storyId: "s" });

describe("Sarvam", () => {
  it("asks sarvam-105b for JSON in our shape", async () => {
    const f = answering(() => reply('{"a":1}'));
    expect(await sarvam("key", f).llm.complete(ask)).toEqual({ text: '{"a":1}', inputTokens: 1_000, outputTokens: 200, finished: true });
    const { url, headers, body } = sent(f);
    expect([url, headers["api-subscription-key"], body.model, body.max_tokens]).toEqual(["https://api.sarvam.ai/v2/chat/completions", "key", "sarvam-105b", 1_000]);
    expect(body.response_format).toEqual({ type: "json_schema", json_schema: { name: "plan", strict: true, schema: ask.jsonSchema } });
    expect(body.reasoning_effort).toBe("none"); // null would leave thinking on
    expect(body.stop).toContain("\n  \n");
    expect(body.messages[0].content).toContain("on a single line");
  });
  it("asks for plain text when no shape is given", async () => {
    const f = answering(() => reply("होरी चला।\n\nधनिया देखती रही।"), () => reply("आधा", "length"));
    const { jsonSchema: _, ...plain } = ask, llm = sarvam("key", f).llm;
    expect(await llm.complete(plain)).toMatchObject({ text: "होरी चला।\n\nधनिया देखती रही।", finished: true });
    const { body } = sent(f);
    expect([body.response_format, body.stop, body.messages[0].content, body.reasoning_effort]).toEqual([undefined, undefined, "rules", "none"]);
    expect((await llm.complete(plain)).finished).toBe(false);
  });
  it("pays for JSON that broke off but never saves it, so the next try asks again", async () => {
    const f = answering(() => reply('{"a":[1]'), () => reply('{"a":[1]}'));
    const studio = live(sarvam("key", f));
    await expect(studio.llm(ask)).rejects.toThrow("cut off");
    expect(await studio.llm(ask)).toBe('{"a":[1]}');
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("never saves an answer that fails its check", async () => {
    const f = answering(() => reply('{"a":""}'), () => reply('{"a":"x"}'));
    const studio = live(sarvam("key", f)), check = (t: string) => { if (!JSON.parse(t).a) throw new Error("empty"); };
    await expect(studio.llm(ask, check)).rejects.toThrow("empty");
    expect(await studio.llm(ask, check)).toBe('{"a":"x"}');
  });
  it("translates with mayura and speaks with bulbul", async () => {
    const f = answering(() => Response.json({ request_id: "1", translated_text: "অনুবাদ", source_language_code: "hi-IN" }), () => new Response(mp3(50)));
    const s = sarvam("key", f);
    expect(await s.translator.translate({ text: "अनुवाद", from: "hi-IN", to: "bn-IN", speakerGender: "female", mode: "formal" })).toBe("অনুবাদ");
    expect(sent(f).body).toEqual({ model: "mayura:v1", input: "अनुवाद", source_language_code: "hi-IN", target_language_code: "bn-IN", speaker_gender: "Female", mode: "formal" });
    expect(await s.tts.speak("नमस्ते", "hi-IN", "voice")).toMatchObject({ contentType: "audio/mpeg", durationMs: 1_200 });
    expect(sent(f, 1)).toMatchObject({ url: "https://api.sarvam.ai/text-to-speech/stream", body: { model: "bulbul:v4-flash", speaker: "voice", output_audio_codec: "mp3" } });
  });
  it("counts playing time frame by frame", () => {
    expect(mp3DurationMs(mp3(125))).toBe(3_000);
    expect(mp3DurationMs(mp3(125, 60))).toBe(3_000);
    expect(mp3DurationMs(new Uint8Array(5_000))).toBe(0);
  });
  it("refuses audio that doesn't play", async () => expect(sarvam("k", answering(() => new Response("oops"))).tts.speak("a", "hi-IN", "v")).rejects.toThrow(/don't play/));
  it.each<[number, string, new (...a: never[]) => Error]>([
    [402, "insufficient_quota_error", Paused], [429, "seat_budget_exhausted_error", Paused], [429, "rate_limit_exceeded_error", NotCharged], [503, "model_overloaded", NotCharged],
    [400, "invalid_request_error", Fatal], [403, "invalid_api_key_error", Fatal],
  ])("answers %i %s the right way", async (status, code, kind) => {
    const e = await sarvam("secret-key", answering(() => failure(status, code))).llm.complete(ask).catch(x => x);
    expect(e).toBeInstanceOf(kind);
    expect(e.message).not.toContain("secret-key");
  });
});

describe("paying", () => {
  it("records the real cost, and a repeat is free unless the script is to be written afresh", async () => {
    const f = answering(() => reply("{}")), studio = live(sarvam("k", f));
    await studio.llm(ask); await studio.llm(ask);
    expect(f).toHaveBeenCalledTimes(1);
    expect(sent(f).body).not.toHaveProperty("variant");
    expect(await spent()).toBeCloseTo(1_000 * PRICES.llmInput + 200 * PRICES.llmOutput);
    await studio.llm({ ...ask, variant: 4 });
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("frees the money when Sarvam was too busy or out of credits, and keeps it booked when unsure", async () => {
    for (const status of [429, 503, 402]) await expect(live(sarvam("k", answering(() => failure(status)))).speak("क".repeat(100), "hi-IN", "v")).rejects.toThrow();
    expect(await spent()).toBe(0);
    await expect(live(sarvam("k", answering(() => failure(500)))).speak("क".repeat(100), "hi-IN", "v")).rejects.toThrow();
    expect(await spent()).toBeCloseTo(0.2);
  });
  it("pays for an answer that was cut off, but never uses or saves it", async () => {
    const studio = live(sarvam("k", answering(() => reply('{"a":', "length"), () => reply("{}"))));
    await expect(studio.llm(ask)).rejects.toThrow(/cut off/);
    expect(await studio.llm(ask)).toBe("{}");
    expect(await spent()).toBeCloseTo(2 * (1_000 * PRICES.llmInput + 200 * PRICES.llmOutput));
  });
  it("stops script calls once the known price has ended", async () => {
    const f = answering(() => reply("{}"));
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${LLM_PRICE_UNTIL}T23:00:00Z`) });
    await live(sarvam("k", f)).llm(ask);
    vi.setSystemTime(new Date(Date.parse(`${LLM_PRICE_UNTIL}T23:00:00Z`) + 2 * 3_600_000));
    await expect(live(sarvam("k", f)).llm({ ...ask, prompt: "new" })).rejects.toThrow(/new price/);
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("pictures", () => {
  const runner = (image: string | undefined) => { const run = vi.fn<Runner["run"]>(async () => ({ image })); return { run }; };
  it("sends the form Workers AI expects and finds out the format", async () => {
    const ai = runner(PNG.toBase64());
    const made = await flux(ai).generate({ prompt: "a cow", width: 480, height: 480, seed: 7, references: [{ id: "p", data: PNG, contentType: "image/png" }] });
    expect(made).toEqual({ data: PNG, contentType: "image/png" });
    const [model, { multipart }] = ai.run.mock.calls[0]!;
    const form = await new Response(multipart.body, { headers: { "content-type": multipart.contentType } }).formData();
    expect(model).toBe("@cf/black-forest-labs/flux-2-klein-4b");
    expect([...form.keys()]).toEqual(["prompt", "width", "height", "seed", "input_image_0"]);
  });
  it("waits for the next day when the free quota is gone, and refuses junk", async () => {
    const stopped = await flux({ run: async () => { throw new Error("3036: You have used up your daily free allocation of 10,000 neurons."); } }).generate({ prompt: "x", width: 1, height: 1 }).catch(e => e);
    expect(stopped).toBeInstanceOf(Paused);
    expect(stopped.resumeAt).toMatch(/T00:00:00/);
    await expect(flux(runner(btoa("hello"))).generate({ prompt: "x", width: 1, height: 1 })).rejects.toThrow(/isn't a picture/);
    await expect(flux(runner(undefined)).generate({ prompt: "x", width: 1, height: 1 })).rejects.toThrow(/no picture/);
  });
});

describe("a whole novel", () => {
  it("finds quotes across line breaks, and only in this story's book", async () => {
    await env.DB.batch([["1", 0, "होरी ने कहा\nगाय आएगी। फिर वह चला।"], ["2", 0, `He said "it's 100% true" & left.`]].map(([page, n, text]) => env.DB.prepare("INSERT INTO passages VALUES ('s', ?, ?, ?)").bind(page, n, text)));
    const found = await findQuotes(env.DB, "s", ["होरी ने  कहा गाय आएगी", `"it's 100% true" &`, "वह राजा बन गया", "वह"]);
    expect([...found]).toEqual(["होरी ने  कहा गाय आएगी", `"it's 100% true" &`]);
    expect((await findQuotes(env.DB, "other", ["होरी ने कहा गाय आएगी"])).size).toBe(0);
  });
  it("fits every book in the library within the budget for one story", async () => {
    const { results } = await env.DB.prepare("SELECT id, text_chars AS chars FROM books").all<{ id: string; chars: number }>();
    for (const b of results) expect(estimateRun(b.chars).inr, b.id).toBeLessThanOrEqual(LIMITS.inrPerStory);
  });
  it("carries on in a new run before the limit on outside calls, repeating nothing", async () => {
    await using workflow = await introspectWorkflow(env.STORY);
    await workflow.modifyAll(async m => { await m.disableRetryDelays(); });
    const usual = LIMITS.unitsPerRun, ids: string[] = [];
    LIMITS.unitsPerRun = 5;
    try {
      const { id } = await startStory(env, "godaan", "hi-IN");
      await vi.waitFor(async () => {
        const s = await env.DB.prepare("SELECT status, run_id FROM stories WHERE id = ?").bind(id).first<{ status: string; run_id: string }>();
        if (!ids.includes(s!.run_id)) ids.push(s!.run_id);
        expect(s!.status).toBe("ready");
      }, { timeout: 10_000, interval: 5 });
      expect(ids.at(-1)).toMatch(/_\d+$/);
      const jobs = (await env.DB.prepare("SELECT stage, attempts FROM jobs WHERE story_id = ?").bind(id).all<{ attempts: number }>()).results;
      expect(jobs.length).toBeGreaterThan(20);
      expect(jobs.every(j => j.attempts === 1)).toBe(true);
    } finally { LIMITS.unitsPerRun = usual; }
  }, 15_000);
  it("writes a fresh script without reading the book again", async () => {
    await using workflow = await introspectWorkflow(env.STORY);
    await workflow.modifyAll(async m => { await m.disableRetryDelays(); });
    const ready = () => vi.waitFor(async () => expect(await env.DB.prepare("SELECT status FROM stories WHERE id = 'godaan-hi-IN'").first("status")).toBe("ready"), { timeout: 8_000, interval: 20 });
    await startStory(env, "godaan", "hi-IN"); await ready();
    const calls = async () => Object.fromEntries((await env.DB.prepare("SELECT operation, count(*) AS n FROM usage GROUP BY 1").all<{ operation: string; n: number }>()).results.map(r => [r.operation, r.n]));
    const before = await calls();
    await startStory(env, "godaan", "hi-IN", { fresh: true }); await ready();
    const after = await calls();
    expect(after["llm extract"]).toBe(before["llm extract"]);
    expect([after["llm bible"], after["llm plan"], after["llm scene"], after["llm teaser"]]).toEqual([2, 2, 16, 2]);
  }, 20_000);
});

describe("narrators", () => {
  const admin = (path: string, method: string, body?: unknown, e: object = {}) =>
    app.request(`/api/admin/narrators/${path}`, { method, headers: { "content-type": "application/json", authorization: "Bearer t" }, ...(body !== undefined && { body: JSON.stringify(body) }) }, { ...env, ADMIN_TOKEN: "t", ASSETS: { fetch: async () => new Response(PNG, { headers: { "content-type": "image/jpeg" } }) }, ...e });
  const narratorOf = async () => (await (await app.request("/api/books/godaan", {}, env)).json() as any).book.author.narrator;
  it("shows the cost first, then draws three frames, the later ones from the first", async () => {
    expect(await (await admin("premchand/closed", "POST")).json()).toEqual({ providerMode: "mock", neurons: expect.closeTo(115.6) });
    expect(await spent()).toBe(0);
    const frame = async (path: string) => (await (await admin(path, "POST")).json() as any).key as string;
    const closed = await frame("premchand/closed?confirm=yes");
    const open = await frame(`premchand/open?confirm=yes&closed=${closed}`), blink = await frame(`premchand/blink?confirm=yes&closed=${closed}`);
    expect(new Set([closed, open, blink]).size).toBe(3);
    const bad = [{}, { closed, open, blink, mouth: [50, 60, 0, 5], eyes: [50, 40, 20, 6] }, { closed: "https://x", open, blink, mouth: [50, 60, 9, 5], eyes: [50, 40, 20, 6] }];
    for (const b of bad) expect((await admin("premchand", "PUT", b)).status).toBe(400);
    expect(await narratorOf()).toBeNull();
    const narrator = { closed, open, blink, mouth: [50, 60, 9, 5], eyes: [50, 40, 20, 6] };
    expect((await admin("premchand", "PUT", narrator)).status).toBe(204);
    expect(await narratorOf()).toEqual(narrator);
    await runSeed(); // setting up again keeps the choice
    expect(await narratorOf()).toEqual(narrator);
    expect((await admin("premchand", "PUT", null)).status).toBe(204);
    expect(await narratorOf()).toBeNull();
  });
  it("draws nobody without a stored public-domain portrait", async () => {
    expect((await admin("tagore/closed?confirm=yes", "POST")).status).toBe(422);
    expect((await admin("premchand/open?confirm=yes", "POST")).status).toBe(422);
  });
});
