import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTHORS } from "../catalog/books.ts";
import { LANGUAGES } from "../src/shared/languages.ts";
import { LIMITS, estimateRun, estimateTranslation } from "../src/worker/config.ts";
import app from "../src/worker/index.ts";
import { Fatal, Paused } from "../src/worker/pipeline/errors.ts";
import { type RunUnit, unit } from "../src/worker/pipeline/jobs.ts";
import { makeStory } from "../src/worker/pipeline/story.ts";
import { createStudio } from "../src/worker/pipeline/studio.ts";
import { checkTranslation, translateStory } from "../src/worker/pipeline/translate.ts";
import { mockProviders } from "../src/worker/providers/mock.ts";
import type { Providers } from "../src/worker/providers/types.ts";
import { progress, releaseWaiting, startStory, storyContext } from "../src/worker/stories.ts";
import { MemoryFileStore } from "../src/worker/storage.ts";
import { runSeed, visitor } from "./setup.ts";

/** The title, 9 scenes with a heading each, and 5 cards with 4 texts each. */
const TEXTS = 1 + 9 * 2 + 5 * 4 - 1; // the teaser has the title of its scene, which is translated once
const files = new MemoryFileStore();

async function make(language: string, change: (p: Providers) => void = () => {}, limits = {}, wrap: (run: RunUnit) => RunUnit = r => r) {
  const id = `godaan-${language}`, providers = mockProviders();
  change(providers);
  const calls = {
    llm: vi.spyOn(providers.llm, "complete"), tts: vi.spyOn(providers.tts, "speak"),
    image: vi.spyOn(providers.images, "generate"), translate: vi.spyOn(providers.translator, "translate"),
  };
  await env.DB.prepare("INSERT INTO stories (id, book_id, language) VALUES (?, 'godaan', ?) ON CONFLICT DO NOTHING").bind(id, language).run();
  const story = await storyContext(env, id);
  const result = await (story.language === story.original ? makeStory : translateStory)(story, {
    db: env.DB, files, source: providers.source, run: wrap((stage, work) => unit(env.DB, id, stage, work)),
    studio: createStudio({ db: env.DB, files, providers, mode: "mock", storyId: id, limits }),
  }).catch((e: Error) => e);
  const count = () => Object.values(calls).reduce((n, c) => n + c.mock.calls.length, 0);
  return { calls, count, error: result instanceof Error ? result : null, manifest: result instanceof Error ? null : result };
}
const status = (language: string) => env.DB.prepare("SELECT status FROM stories WHERE id = ?").bind(`godaan-${language}`).first("status");

beforeEach(async () => {
  await env.DB.batch(["notifications", "requests", "jobs", "scenes", "usage", "provider_cache", "stories"].map(t => env.DB.prepare(`DELETE FROM ${t}`)));
  await runSeed();
});

describe("translation checks", () => {
  const hindi = "होरी पाँच बीघे का किसान है और उसने 1936 में अस्सी रुपये की गाय देखी थी।";
  const bengali = "হোরি পাঁচ বিঘার চাষি আর সে ১৯৩৬ সালে আশি টাকার একটি গাই দেখেছিল।";
  it("accepts a good translation, with digits in either script", () => expect(checkTranslation(hindi, bengali, "bn-IN")).toEqual([]));
  it.each([
    ["nothing", "  ", "bn-IN", "empty"],
    ["the wrong script", "Hori is a farmer who saw a cow worth eighty rupees in 1936.", "bn-IN", "not written in Bengali"],
    ["a cut-off answer", "হোরি ১৯৩৬", "bn-IN", "missing"],
    ["a runaway answer", `${bengali} ${bengali} ${bengali} ${bengali}`, "bn-IN", "far longer"],
    ["a changed number", bengali.replace("১৯৩৬", "১৯৬৩"), "bn-IN", "number 1936 is missing"],
    ["untranslated text in a shared script", hindi, "mr-IN", "not translated"],
  ])("rejects %s", (_, text, to, why) => expect(checkTranslation(hindi, text, to).join()).toContain(why));
  it("treats 1,00,000 and 100000 as the same number", () => expect(checkTranslation("उसके पास 1,00,000 रुपये थे", "He had 100000 rupees", "en-IN")).toEqual([]));
});

describe("translating a story", () => {
  it("keeps the pictures and scene order, and gives each language its own words and times", async () => {
    const hi = await make("hi-IN");
    for (const language of ["en-IN", "bn-IN"]) {
      const t = await make(language);
      expect(t.error).toBeNull();
      expect([t.calls.image.mock.calls.length, t.calls.llm.mock.calls.length]).toEqual([0, 0]);
      expect(t.calls.translate).toHaveBeenCalledTimes(TEXTS);
      for (const part of ["story", "teaser"] as const) {
        const a = hi.manifest!.parts[part], b = t.manifest!.parts[part];
        expect(b.map(x => x.image)).toEqual(a.map(x => x.image));
        for (const [i, x] of b.entries()) {
          expect(x.audio).not.toBe(a[i]!.audio);
          expect(x.subtitles[0]!.text).not.toBe(a[i]!.subtitles[0]!.text);
          expect(x.subtitles.at(-1)!.endMs).toBe(x.durationMs);
        }
      }
      expect(await status(language)).toBe("ready");
    }
  });
  it("makes no provider call the second time", async () => {
    await make("hi-IN");
    const first = await make("bn-IN");
    expect(first.count()).toBe(TEXTS + 9);
    expect((await make("bn-IN")).count()).toBe(0);
    await env.DB.prepare("DELETE FROM jobs").run(); // only the provider cache is left
    const again = await make("bn-IN");
    expect([again.count(), again.manifest]).toEqual([0, first.manifest]);
  });
  it("continues after a crash without repeating finished work", async () => {
    await make("hi-IN");
    const cut = await make("en-IN", undefined, {}, run => (stage, work) => { if (stage === "translate:story:4") throw new Error("killed"); return run(stage, work); });
    expect(cut.error!.message).toBe("killed");
    const rest = await make("en-IN");
    expect(cut.count() + rest.count()).toBe(TEXTS + 9);
    expect(rest.manifest!.parts.story).toHaveLength(8);
  });
  it("retries a bad translation once in a plainer style, and saves only the good one", async () => {
    await make("hi-IN");
    const t = await make("bn-IN", p => {
      const real = p.translator.translate;
      p.translator.translate = async r => (r.mode === "formal" ? real(r) : "Sorry, I cannot do that.");
    });
    expect(t.error).toBeNull();
    expect(t.calls.translate).toHaveBeenCalledTimes(TEXTS * 2 + 1); // the shared title is tried again, because a bad answer is never saved
    expect(JSON.stringify(t.manifest)).not.toContain("Sorry");
  });
  it("stops with a reason after two bad translations, and a later try asks again", async () => {
    await make("hi-IN");
    const bad = await make("bn-IN", p => { const real = p.translator.translate; p.translator.translate = async r => (r.text === "भूसे की बात" ? "Fodder" : real(r)); });
    expect(bad.error).toBeInstanceOf(Fatal);
    expect(bad.error!.message).toMatch(/Bengali translation of scene 7 failed twice: not written in Bengali/);
    const ok = await make("bn-IN");
    expect(ok.error).toBeNull();
    expect(ok.calls.translate).toHaveBeenCalledTimes(2 * 3 + 5 * 4 - 1); // scenes 7 and 8, the teaser without its title, and the cards
  });
  it("will not translate an unfinished original", async () => expect((await make("bn-IN")).error!.message).toContain("Hindi original isn't finished"));
  it("uses a woman's voice and grammar for Jane Austen, and tells her book in English", async () => {
    await env.DB.prepare("INSERT INTO stories (id, book_id, language) VALUES ('pp-en', 'pride-and-prejudice', 'en-IN'), ('pp-hi', 'pride-and-prejudice', 'hi-IN')").run();
    expect(await storyContext(env, "pp-en")).toMatchObject({ original: "en-IN", gender: "female", voice: "simran_en_narration" });
    expect(await storyContext(env, "pp-hi")).toMatchObject({ gender: "female", voice: "roopa_hi_narration" });
    expect(AUTHORS.every(a => a.narratorGender)).toBe(true);
  });
});

describe("spending limits", () => {
  it("pauses at the daily rupee limit across all stories, then continues the next day", async () => {
    await make("hi-IN");
    await env.DB.prepare("INSERT INTO usage (provider, operation, unit, amount) SELECT 'mock', 'another story', 'inr', ? - sum(amount) FROM usage WHERE unit = 'inr'").bind(LIMITS.inrPerDay - 0.1).run();
    const stop = await make("bn-IN");
    expect(stop.error).toBeInstanceOf(Paused);
    expect((stop.error as Paused).resumeAt).toMatch(/T00:00:00.000Z$/);
    expect(await env.DB.prepare("SELECT sum(amount) AS n FROM usage WHERE unit = 'inr' AND day = date('now')").first<number>("n")).toBeLessThanOrEqual(LIMITS.inrPerDay);
    await env.DB.prepare("UPDATE usage SET day = date(day, '-1 day')").run();
    expect((await make("bn-IN")).error).toBeNull();
  });
  it("does not wait for tomorrow when the story's own budget is gone", async () => {
    await make("hi-IN");
    const stop = await make("bn-IN", undefined, { inrPerStory: 0.01, inrPerDay: 0.01 });
    expect(stop.error).toMatchObject({ resumeAt: null });
  });
  it("cannot pass the daily limit with parallel calls from different stories", async () => {
    await env.DB.prepare("INSERT INTO stories (id, book_id, language) VALUES ('a', 'godaan', 'ta-IN'), ('b', 'godaan', 'te-IN')").run();
    const providers = mockProviders(5);
    const studios = ["a", "b"].map(storyId => createStudio({ db: env.DB, files, providers, mode: "mock", storyId, limits: { inrPerDay: 0.5 } }));
    const all = await Promise.allSettled([1, 2, 3].flatMap(i => studios.map((s, n) => s.speak(`${n}${i}`.padEnd(100, "x"), "ta-IN", "v")))); // ₹0.20 each
    expect(all.filter(r => r.status === "fulfilled")).toHaveLength(2);
  });
  it("fits a full-length translation in the story budget", () => {
    expect(estimateTranslation().inr).toBeLessThanOrEqual(LIMITS.inrPerStory);
    expect(estimateRun(1_000_000).inr).toBeLessThan(LIMITS.inrPerDay);
  });
});

describe("requests", () => {
  /** A stand-in for Workflows that remembers what was started. */
  function workflows() {
    const runs = new Map<string, { storyId: string; status: string }>();
    const STORY = {
      get: async (id: string) => { const r = runs.get(id); if (!r) throw new Error("instance.not_found"); return { status: async () => ({ status: r.status }), terminate: async () => { r.status = "terminated"; } }; },
      create: async ({ id, params }: any) => { await new Promise(r => setTimeout(r, 5)); runs.set(id, { ...params, status: "running" }); },
    };
    return { env: { ...env, STORY } as unknown as Env, started: () => [...runs.values()].map(r => r.storyId) };
  }
  const finishHindi = () => env.DB.prepare("UPDATE stories SET status = 'ready' WHERE id = 'godaan-hi-IN'").run();
  const post = async (e: Env, path: string) => app.request(`/api/stories/${path}`, { method: "POST", headers: { cookie: (await visitor()).cookie } }, e);

  it("shares one run between people asking at the same moment", async () => {
    const w = workflows();
    await make("hi-IN");
    const answers = await Promise.all(Array.from({ length: 6 }, async () => (await post(w.env, "godaan/bn-IN")).json() as any));
    expect(w.started()).toEqual(["godaan-bn-IN"]);
    expect(answers.every(a => a.state === "making")).toBe(true);
  });
  it("makes the original first, once, then starts everything that waited for it", async () => {
    const w = workflows();
    const states = await Promise.all(["bn-IN", "en-IN", "bn-IN"].map(l => startStory(w.env, "godaan", l).then(r => r.state)));
    expect(states).toEqual(["waiting", "waiting", "waiting"]);
    expect(w.started()).toEqual(["godaan-hi-IN"]);
    expect(await progress(w.env, "godaan", "bn-IN")).toMatchObject({ state: "making", original: "hi-IN" });
    await finishHindi();
    await Promise.all([releaseWaiting(w.env, "godaan", "hi-IN", true), startStory(w.env, "godaan", "bn-IN")]);
    expect(w.started().sort()).toEqual(["godaan-bn-IN", "godaan-en-IN", "godaan-hi-IN"]);
  });
  it("tells waiting translations when the original fails", async () => {
    const w = workflows();
    await startStory(w.env, "godaan", "bn-IN");
    await releaseWaiting(w.env, "godaan", "hi-IN", false);
    expect(await progress(w.env, "godaan", "bn-IN")).toMatchObject({ state: "failed", canStart: true });
  });
  it("starts nothing for a finished language", async () => {
    const w = workflows();
    await make("hi-IN"); await make("bn-IN");
    expect(await (await post(w.env, "godaan/bn-IN")).json()).toMatchObject({ state: "ready" });
    expect(w.started()).toEqual([]);
  });
  it("lets visitors start only the free samples, and nothing in live mode without a bot check set up", async () => {
    const w = workflows();
    for (const path of ["godaan/ta-IN", "gora/bn-IN", "godaan/xx"]) expect((await post(w.env, path)).status, path).toBe(403);
    expect((await post(w.env, "nope/hi-IN")).status).toBe(422);
    const live = { ...w.env, PROVIDER_MODE: "live" } as unknown as Env;
    expect((await post(live, "godaan/bn-IN")).status).toBe(403);
    expect((await (await app.request("/api/books/godaan", {}, live)).json() as any).languages.every((l: any) => l.state === "unavailable")).toBe(true);
    expect(w.started()).toEqual([]);
    expect(await env.DB.prepare("SELECT count(*) AS n FROM stories").first("n")).toBe(0);
  });
  it("lists every language with what can be done with it", async () => {
    await make("hi-IN");
    const { languages, sample } = await (await app.request("/api/books/godaan", {}, env)).json() as any;
    expect(sample).toBe(true);
    expect(languages).toHaveLength(LANGUAGES.length);
    const of = Object.fromEntries(languages.map((l: any) => [l.language, l.state]));
    expect(of).toMatchObject({ "hi-IN": "ready", "bn-IN": "can-make", "en-IN": "can-make", "ta-IN": "unavailable" });
  });
});

describe("progress", () => {
  const running = { ...env, STORY: { get: async () => ({ status: async () => ({ status: "running" }) }) } } as unknown as Env;
  const begin = () => env.DB.prepare("UPDATE stories SET status = 'generating', run_id = 'r', run_started_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE status = 'pending'").run();
  it.each(["hi-IN", "bn-IN"])("only moves forward while %s is made", async language => {
    if (language !== "hi-IN") await make("hi-IN");
    const seen: { step: string; percent: number }[] = [];
    await make(language, undefined, {}, run => async (stage, work) => {
      await begin();
      const result = await run(stage, work);
      if (stage !== "manifest") seen.push((await progress(running, "godaan", language))!);
      return result;
    });
    const percents = seen.map(s => s.percent);
    expect(percents).toEqual([...percents].sort((a, b) => a - b));
    expect(percents.at(-1)).toBeGreaterThan(90);
    expect([...new Set(seen.map(s => s.step))]).toEqual(language === "hi-IN" ? ["reading", "writing", "cards", "drawing", "recording"] : ["translating", "recording"]);
    expect(await progress(running, "godaan", language)).toMatchObject({ state: "ready", percent: 100 });
  });
  it("explains a pause, a bad translation and a dead run without internal details", async () => {
    await make("hi-IN"); await make("bn-IN", undefined, { inrPerDay: 0 }); await begin();
    expect(await progress(running, "godaan", "bn-IN")).toMatchObject({ state: "making", resumesAt: expect.stringMatching(/T00:00:00/) });
    await env.DB.prepare("DELETE FROM jobs WHERE story_id = 'godaan-bn-IN'").run();
    const gone = { ...env, STORY: { get: async () => ({ status: async () => ({ status: "terminated" }) }) } } as unknown as Env;
    expect(await progress(gone, "godaan", "bn-IN")).toMatchObject({ state: "failed", canStart: true, reason: expect.stringContaining("stopped partway") });
    await make("bn-IN", p => { p.translator.translate = async () => "secret internal text"; });
    await env.DB.prepare("UPDATE stories SET status = 'failed' WHERE id = 'godaan-bn-IN'").run();
    const failed = await progress(running, "godaan", "bn-IN");
    expect(failed!.reason).toBe("The translation didn't pass our checks.");
    expect(JSON.stringify(failed)).not.toContain("Latin");
  });
});
