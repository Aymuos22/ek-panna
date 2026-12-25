import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ManifestScene } from "../src/shared/api.ts";
import { PRICES } from "../src/worker/config.ts";
import app from "../src/worker/index.ts";
import { type RunUnit, unit } from "../src/worker/pipeline/jobs.ts";
import { makeStory } from "../src/worker/pipeline/story.ts";
import { createStudio } from "../src/worker/pipeline/studio.ts";
import { mockProviders } from "../src/worker/providers/mock.ts";
import { audioMs, cutAudio, joinAudio } from "../src/worker/providers/mp3.ts";
import { sarvam } from "../src/worker/providers/sarvam.ts";
import type { DubRequest } from "../src/worker/providers/types.ts";
import { R2FileStore } from "../src/worker/storage.ts";
import { storyContext } from "../src/worker/stories.ts";
import { chooseClips, layOut, readSrt } from "../src/worker/trailers.ts";
import { runSeed } from "./setup.ts";

const scene = (n: number, ...seconds: number[]): ManifestScene => {
  let at = 0;
  return { title: `t${n}`, image: `i${n}`, audio: `a${n}`, durationMs: 0, subtitles: seconds.map((s, i) => ({ text: `s${n}.${i}`, startMs: at, endMs: (at += s * 1_000) })) };
};
/** The shape of Godaan's real teaser. */
const teaser = [scene(0, 1, 2, 8, 5, 2, 5), scene(1, 4, 6, 10, 4), scene(2, 8, 7, 8, 5, 11)];
const wav = async (text = "एक लंबा वाक्य जो कई पलों तक चलता है") => { const { durationMs: _, ...media } = await mockProviders().tts.speak(text, "hi-IN", "x"); return media; };

describe("cutting a trailer", () => {
  it("takes the opening and the last question, within 30 seconds", () => {
    expect(chooseClips(teaser)).toEqual([{ scene: 0, from: 0, to: 4 }, { scene: 2, from: 4, to: 4 }]);
    expect(layOut(teaser, chooseClips(teaser)).durationMs).toBe(29_000);
    expect(chooseClips([scene(0, 3, 3, 3)])).toEqual([{ scene: 0, from: 0, to: 2 }]);
    expect(chooseClips([scene(0, 25, 25)])).toEqual([{ scene: 0, from: 1, to: 1 }]);
  });
  it("moves subtitles and pictures to their place in the trailer", () => {
    const { cuts, subtitles, pictures, durationMs } = layOut(teaser, [{ scene: 0, from: 1, to: 2 }, { scene: 2, from: 1, to: 1 }, { scene: 2, from: 4, to: 4 }]);
    expect(cuts).toEqual([{ audio: "a0", fromMs: 1_000, toMs: 11_000 }, { audio: "a2", fromMs: 8_000, toMs: 15_000 }, { audio: "a2", fromMs: 28_000, toMs: 39_000 }]);
    expect(subtitles.map(s => [s.text, s.startMs])).toEqual([["s0.1", 0], ["s0.2", 2_000], ["s2.1", 10_000], ["s2.4", 17_000]]);
    expect([pictures, durationMs]).toEqual([[{ image: "i0", startMs: 0 }, { image: "i2", startMs: 10_000 }], 28_000]);
  });
  it.each([[[]], [[{ scene: 9, from: 0, to: 0 }]], [[{ scene: 0, from: 2, to: 1 }]], [[{ scene: 0, from: 0, to: 9 }]], [[{ scene: 0, from: 0.5, to: 1 }]], [[{ scene: 0, from: 0, to: 5 }, { scene: 1, from: 0, to: 3 }]]])("refuses clips that don't exist or are too long: %j", clips =>
    expect(() => layOut(teaser, clips)).toThrow());
  it("joins recordings into one that plays for as long as its parts", async () => {
    const whole = await wav(), a = cutAudio(whole, 0, 500), b = cutAudio(whole, 1_000, 1_800), both = joinAudio([a, b]);
    expect(audioMs(both)).toBe(audioMs(a) + audioMs(b));
    expect(audioMs({ data: new Uint8Array(60), contentType: "audio/wav" })).toBe(0);
  });
});

describe("subtitles from Sarvam", () => {
  it("are read, and held to the recording", () => expect(readSrt("\ufeff1\r\n00:00:00,000 --> 00:00:02,500\r\nHello <i>there</i>\r\nyou\r\n\r\n2\r\n00:00:02.500 --> 00:01:09.000\r\nBye\r\n", 5_000))
    .toEqual([{ text: "Hello there you", startMs: 0, endMs: 2_500 }, { text: "Bye", startMs: 2_500, endMs: 5_000 }]));
  it("may be missing", () => { for (const s of ["", "nonsense", "1\n00:00:00,000 --> 00:00:01,000\n"]) expect(readSrt(s, 5_000)).toEqual([]); });
});

describe("Content Studio", () => {
  const request = async (): Promise<DubRequest> => ({ audio: await wav(), from: "hi-IN", to: "od-IN", gender: "male", name: "godaan-od-IN", sample: [] });
  const created = (extra = {}) => Response.json({ data: { job_id: "dub_1", upload_url: "https://store.test/up?sig=1", voice_cloning: false, ...extra } });
  it("never clones a voice, and keeps our key away from the signed address", async () => {
    const f = vi.fn(async (url: string, _init: RequestInit) => (url.endsWith("/jobs") ? created() : new Response("{}")));
    expect(await sarvam("key", f).dubber.start(await request())).toBe("dub_1");
    expect(f.mock.calls.map(([url, i]) => `${i.method} ${url}`)).toEqual(["POST https://api.sarvam.ai/dubbing/jobs", "PUT https://store.test/up?sig=1", "POST https://api.sarvam.ai/dubbing/jobs/dub_1/start"]);
    expect(JSON.parse(f.mock.calls[0]![1].body as string)).toMatchObject({ src_lang: "hi-IN", target_langs: ["or-IN"], voice_cloning: false, voice_id: "shubh", num_speakers: 1, editor_flow: false });
    expect(f.mock.calls[1]![1].headers).toEqual({ "content-type": "audio/wav", "x-ms-blob-type": "BlockBlob" });
  });
  it("starts nothing if Sarvam says it would clone, or the recording can't be sent", async () => {
    for (const [answer, sent, why] of [[created({ voice_cloning: true }), 200, /clone/], [created(), 403, /could not be sent/]] as const) {
      const f = vi.fn(async (url: string) => (url.endsWith("/jobs") ? answer.clone() : new Response("", { status: sent })));
      await expect(sarvam("key", f).dubber.start(await request())).rejects.toThrow(why);
      expect(f.mock.calls.some(([url]) => url.endsWith("/start"))).toBe(false);
    }
  });
  it("waits for the job and then for its files", async () => {
    let status = "in_progress", exports: object[] = [];
    const f = async (url: string) => url.endsWith("live-status") ? Response.json({ data: { status, error_message: "why" } }) : url.includes("export-status") ? Response.json({ data: { exports } }) : new Response(url.endsWith("srt") ? "text" : new Uint8Array([1, 2]));
    const { dubber } = sarvam("key", f), done = (type: string) => ({ target_language: "or-IN", export_type: type, status: "completed", download_url: `https://store.test/${type}` });
    expect(await dubber.result("j", "od-IN")).toBeNull();
    status = "completed";
    expect(await dubber.result("j", "od-IN")).toBeNull();
    exports = [done("audio"), { ...done("srt"), status: "in_progress", download_url: undefined }];
    expect(await dubber.result("j", "od-IN")).toBeNull();
    exports = [done("audio"), done("srt")];
    expect(await dubber.result("j", "od-IN")).toMatchObject({ srt: "text", audio: { contentType: "audio/wav" } });
    status = "failed";
    await expect(dubber.result("j", "od-IN")).rejects.toThrow(/failed: why/);
  });
});

describe("a trailer", () => {
  const call = async (path: string, method = "GET", body: object = {}) => {
    const r = await app.request(`/api${path}`, { method, headers: { "content-type": "application/json" }, ...(method === "GET" ? {} : { body: JSON.stringify(body) }) }, env);
    return { status: r.status, json: (await r.json()) as any };
  };
  const spent = () => env.DB.prepare("SELECT count(*) AS n, coalesce(sum(amount), 0) AS inr FROM usage WHERE operation LIKE 'dub%'").first<{ n: number; inr: number }>();
  beforeEach(async () => {
    vi.stubEnv("DEV", true);
    await env.DB.batch(["trailers", "flashcards", "jobs", "scenes", "passages", "usage", "provider_cache", "stories"].map(t => env.DB.prepare(`DELETE FROM ${t}`)));
    await runSeed();
    const id = "godaan-hi-IN", providers = mockProviders(), files = new R2FileStore(env.FILES);
    await env.DB.prepare("INSERT INTO stories (id, book_id, language) VALUES (?, 'godaan', 'hi-IN')").bind(id).run();
    const run: RunUnit = (stage, work) => unit(env.DB, id, stage, work);
    await makeStory(await storyContext(env, id), { db: env.DB, files, source: providers.source, run, studio: createStudio({ db: env.DB, files, providers, mode: "mock", storyId: id }) });
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("is priced first, made once, and public only when a person publishes it", async () => {
    const quote = (await call("/admin/trailers/godaan/en-IN", "POST")).json;
    expect(quote.state).toBe("none");
    expect(quote.inr).toBeGreaterThan(0);
    expect((await spent())!.n).toBe(0);
    const made = (await call("/admin/trailers/godaan/en-IN", "POST", { confirm: true })).json;
    expect(made.state).toBe("check");
    expect(made.subtitles.map((s: { text: string }) => s.text).join(" ")).toMatch(/^[\x20-\x7e’‘“”–—]+$/);
    const after = (await spent())!;
    expect(after.n).toBe(1);
    expect(after.inr).toBeLessThanOrEqual(quote.inr);
    expect(after.inr / PRICES.dubSecond).toBeCloseTo(Math.round(after.inr / PRICES.dubSecond));
    await call("/admin/trailers/godaan/en-IN", "POST", { confirm: true });
    expect((await spent())!.n).toBe(1);
    expect((await call("/trailers/godaan/en-IN")).status).toBe(404);
    expect((await call("/books/godaan")).json.trailers).toEqual([]);

    expect((await call("/admin/trailers/godaan/en-IN/publish", "POST")).status).toBe(200);
    expect((await call("/books/godaan")).json.trailers).toEqual(["en-IN"]);
    const { json } = await call("/trailers/godaan/en-IN");
    expect(json).toMatchObject({ language: "en-IN", dubbedFrom: "hi-IN", narratorLabel: "AI portrayal of Premchand", languages: ["en-IN"], sample: true });
    expect(json.pictures[0].startMs).toBe(0);
    expect((await app.request(`/api/files/${json.audio}`, {}, env)).headers.get("content-type")).toBe("audio/wav");
  });
  it("can have its recording replaced by a smaller one until it is public", async () => {
    const put = async (body: Uint8Array, type = "audio/mp4") => (await app.request("/api/admin/trailers/godaan/en-IN/audio", { method: "PUT", headers: { "content-type": type }, body: body as Uint8Array<ArrayBuffer> }, env)).status;
    const m4a = new Uint8Array([0, 0, 0, 8, 0x66, 0x74, 0x79, 0x70, 1, 2, 3]);
    expect(await put(m4a)).toBe(422);
    await call("/admin/trailers/godaan/en-IN", "POST", { confirm: true });
    expect([await put(m4a, "text/plain"), await put(new Uint8Array(20)), await put(new Uint8Array(1_000_001)), await put(m4a)]).toEqual([400, 422, 413, 200]);
    await call("/admin/trailers/godaan/en-IN/publish", "POST");
    expect(await put(m4a)).toBe(422);
    const { audio, durationMs } = (await call("/trailers/godaan/en-IN")).json;
    expect(durationMs).toBeGreaterThan(1_000);
    expect((await app.request(`/api/files/${audio}`, {}, env)).headers.get("content-type")).toBe("audio/mp4");
  });
  it("in the book's own language is only cut, for free", async () => {
    const { json } = await call("/admin/trailers/godaan/hi-IN", "POST", { confirm: true });
    expect([json.state, json.inr, (await spent())!.n]).toEqual(["check", 0, 0]);
    await call("/admin/trailers/godaan/hi-IN/publish", "POST");
    expect((await call("/trailers/godaan/hi-IN")).json.dubbedFrom).toBeNull();
  });
  it("needs the story, a language we offer, and a book we may use", async () => {
    expect((await call("/admin/trailers/gora/en-IN", "POST", { confirm: true })).status).toBe(422);
    expect((await call("/admin/trailers/godaan/xx", "POST", { confirm: true })).status).toBe(422);
    expect((await call("/admin/trailers/godaan/en-IN/publish", "POST")).status).toBe(422);
    await call("/admin/trailers/godaan/hi-IN", "POST", { confirm: true }); await call("/admin/trailers/godaan/hi-IN/publish", "POST");
    await env.DB.prepare("UPDATE authors SET death_year = 2020 WHERE id = (SELECT author_id FROM books WHERE id = 'godaan')").run();
    expect((await call("/trailers/godaan/hi-IN")).status).toBe(404);
    expect((await call("/admin/trailers/godaan/en-IN", "POST", { confirm: true })).status).toBe(404);
  });
  it("is made by admins only", async () => {
    vi.stubEnv("DEV", false);
    expect((await app.request("/api/admin/trailers/godaan/en-IN", { method: "POST", body: "{}", headers: { "content-type": "application/json" } }, env)).status).toBe(404);
    expect((await spent())!.n).toBe(0);
  });
});
