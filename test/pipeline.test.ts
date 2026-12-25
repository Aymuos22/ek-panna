import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import html from "../src/worker/fixtures/godaan-1.html?raw";
import * as sample from "../src/worker/fixtures/godaan.ts";
import { LIMITS, estimateRun } from "../src/worker/config.ts";
import { Fatal, Paused } from "../src/worker/pipeline/errors.ts";
import { type RunUnit, unit } from "../src/worker/pipeline/jobs.ts";
import { checkScript, makeStory } from "../src/worker/pipeline/story.ts";
import { createStudio } from "../src/worker/pipeline/studio.ts";
import { appearsIn, assertComplete, chunk, extractText, subtitles } from "../src/worker/pipeline/text.ts";
import { mockProviders } from "../src/worker/providers/mock.ts";
import type { Providers } from "../src/worker/providers/types.ts";
import { MemoryFileStore } from "../src/worker/storage.ts";
import { cleanWikisource } from "../src/worker/sources.ts";
import { storyContext } from "../src/worker/stories.ts";
import { runSeed } from "./setup.ts";

const ID = "godaan-hi-IN";
const text = cleanWikisource(html).text;
const events = sample.events.map((e, i) => ({ id: `e${i + 1}`, ...e }));

function setup(change: (p: Providers) => void = () => {}, limits = {}) {
  const providers = mockProviders();
  change(providers);
  const calls = { llm: vi.spyOn(providers.llm, "complete"), tts: vi.spyOn(providers.tts, "speak"), image: vi.spyOn(providers.images, "generate") };
  const files = new MemoryFileStore();
  const go = async (wrap: (run: RunUnit) => RunUnit = r => r) => makeStory(await storyContext(env, ID), {
    db: env.DB, files, source: providers.source, run: wrap((stage, work) => unit(env.DB, ID, stage, work)),
    studio: createStudio({ db: env.DB, files, providers, mode: "mock", storyId: ID, limits }),
  });
  const count = () => calls.llm.mock.calls.length + calls.tts.mock.calls.length + calls.image.mock.calls.length;
  return { go, calls, count, files };
}
beforeEach(async () => {
  await env.DB.batch(["jobs", "scenes", "usage", "provider_cache", "stories"].map(t => env.DB.prepare(`DELETE FROM ${t}`)));
  await runSeed();
  await env.DB.prepare("INSERT INTO stories (id, book_id, language) VALUES (?, 'godaan', 'hi-IN')").bind(ID).run();
});

describe("source text", () => {
  it("keeps the whole chapter, including lines wrapped in <dd>", () => {
    expect(() => assertComplete(html, extractText(html))).not.toThrow();
    expect(appearsIn(text, "होरी किसान था और किसी के जलते हुए घर में हाथ सेंकना उसने सीखा ही न था")).toBe(true);
    expect(text).not.toMatch(/<|&#|mw-parser/);
  });
  it("rejects the lossy extraction we first used", () => {
    const onlyParagraphs = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map(m => m[1]!.replace(/<[^>]+>/g, "")).join("\n");
    expect(() => assertComplete(html, onlyParagraphs)).toThrow(Fatal);
  });
  it("chunks without losing or exceeding anything", () => {
    const parts = chunk(text, 500);
    expect(parts.join("")).toBe(text);
    expect(Math.max(...parts.map(p => p.length))).toBeLessThanOrEqual(500);
  });
  it("times subtitles across the whole scene without gaps", () => {
    const subs = subtitles("एक वाक्य। दूसरा बड़ा वाक्य है! तीसरा?", 9000);
    expect(subs).toHaveLength(3);
    expect([subs[0]!.startMs, subs[2]!.endMs]).toEqual([0, 9000]);
    expect(subs[1]!.startMs).toBe(subs[0]!.endMs);
  });
});

describe("script checks", () => {
  const broken = (change: (s: typeof sample.script) => void) => { const s = structuredClone(sample.script); change(s); return checkScript(s, events, text).join(); };
  it("passes the sample script, whose every citation is in the source", () => expect(checkScript(sample.script, events, text)).toEqual([]));
  it("catches made-up citations and quotes", () => {
    expect(broken(s => { s.scenes[0]!.eventIds = ["e999"]; })).toContain("unknown event");
    expect(broken(s => { s.scenes[0]!.eventIds = []; })).toContain("cites nothing");
    expect(broken(s => { s.scenes[0]!.narration = "होरी ने कहा, “मैं राजा बनूँगा आज”"; })).toContain("not in the source");
    const fake = events.map(e => ({ ...e, quote: "यह वाक्य पुस्तक में कहीं नहीं है" }));
    expect(checkScript(sample.script, fake, text).join()).toContain("not in the source");
  });
  it("enforces the 30-picture limit", () =>
    expect(broken(s => { s.scenes = Array.from({ length: 31 }, () => s.scenes[0]!); })).toContain("More than 30"));
});

describe("pipeline", () => {
  it("makes a playable story", async () => {
    const { go, files } = setup();
    const m = await go();
    expect(m).toMatchObject({ sample: true, narratorLabel: "AI portrayal of Premchand" });
    expect([m.parts.story.length, m.parts.teaser.length]).toEqual([8, 1]);
    for (const x of [...m.parts.story, ...m.parts.teaser]) {
      expect(await files.exists(x.image) && await files.exists(x.audio)).toBe(true);
      expect(x.subtitles.at(-1)!.endMs).toBe(x.durationMs);
    }
    expect(await env.DB.prepare("SELECT status FROM stories").first("status")).toBe("ready");
    expect(await env.DB.prepare("SELECT count(*) AS n FROM scenes").first("n")).toBe(9);
  });
  it("makes no provider call on a rerun, even with the job records gone", async () => {
    const { go, count } = setup();
    const first = await go(), calls = count();
    expect(calls).toBeGreaterThan(0);
    await go();
    await env.DB.prepare("DELETE FROM jobs").run();
    expect(await go()).toEqual(first);
    expect(count()).toBe(calls);
    expect(await env.DB.prepare("SELECT count(*) AS n FROM usage").first("n")).toBe(calls);
  });
  it("resumes after a crash without repeating finished units", async () => {
    const { go, count, calls } = setup();
    await expect(go(run => (stage, work) => { if (stage === "image:5") throw new Error("killed"); return run(stage, work); })).rejects.toThrow("killed");
    expect(calls.image).toHaveBeenCalledTimes(4);
    await go();
    expect(calls.image).toHaveBeenCalledTimes(8);
    expect(await env.DB.prepare("SELECT max(attempts) AS n FROM jobs").first("n")).toBe(1);
    expect(count()).toBe(await env.DB.prepare("SELECT count(*) AS n FROM usage").first("n"));
  });
  it("pauses when the daily image quota runs out, then continues after the reset", async () => {
    const { go, calls } = setup(undefined, { neuronsPerDay: 105 * 3 });
    const stop = await go().catch(e => e);
    expect(stop).toBeInstanceOf(Paused);
    expect(new Date(stop.resumeAt).getTime()).toBeGreaterThan(Date.now());
    expect(stop.resumeAt).toMatch(/T00:00:00.000Z$/);
    expect(calls.image).toHaveBeenCalledTimes(3);
    expect(await env.DB.prepare("SELECT status, resume_after FROM jobs WHERE stage = 'image:4'").first()).toEqual({ status: "paused", resume_after: stop.resumeAt });
    for (const reached of [6, 8]) { // each new day allows three more
      await env.DB.prepare("UPDATE usage SET day = date(day, '-1 day')").run();
      await go().catch(() => {});
      expect(calls.image).toHaveBeenCalledTimes(reached);
    }
    expect(await env.DB.prepare("SELECT status FROM stories").first("status")).toBe("ready");
  });
  it("stops before spending past the story budget", async () => {
    const { go, count } = setup(undefined, { inrPerStory: 0.01 });
    expect(await go().catch(e => e)).toMatchObject({ resumeAt: null });
    expect(count()).toBe(0);
  });
  it("cannot pass a limit with parallel calls", async () => {
    const providers = mockProviders(5);
    const studio = createStudio({ db: env.DB, files: new MemoryFileStore(), providers, mode: "mock", storyId: ID, limits: { neuronsPerDay: 250 } });
    const all = await Promise.allSettled([1, 2, 3, 4, 5].map(i => studio.image({ prompt: `p${i}`, width: 1, height: 1 })));
    expect(all.filter(r => r.status === "fulfilled")).toHaveLength(2);
  });
  it("corrects a bad script once, and gives up if it stays bad", async () => {
    const bad = JSON.stringify({ ...sample.script, scenes: sample.script.scenes.map(x => ({ ...x, eventIds: ["e999"] })) });
    const badScripts = (times: number) => (p: Providers) => {
      const real = p.llm.complete; let left = times;
      p.llm.complete = async r => (r.task === "script" && left-- > 0 ? { text: bad, inputTokens: 1, outputTokens: 1 } : real(r));
    };
    await expect(setup(badScripts(2)).go()).rejects.toThrow(/failed its fact-check/);
    await env.DB.batch(["jobs", "provider_cache"].map(t => env.DB.prepare(`DELETE FROM ${t}`)));
    const second = setup(badScripts(1));
    await second.go();
    expect(second.calls.llm.mock.calls.filter(([r]) => r.task === "script")[1]![0].prompt).toContain("Correct these problems");
  });
  it("does not save a failed unit", async () => {
    let n = 0;
    const work = async () => { if (!n++) throw new Error("network"); return "ok"; };
    await expect(unit(env.DB, ID, "x", work)).rejects.toThrow("network");
    expect(await unit(env.DB, ID, "x", work)).toBe("ok");
  });
});

it("estimates a whole novel below the per-story budget", () => {
  const e = estimateRun(1_000_000);
  expect(e.inr).toBeGreaterThan(24);
  expect(e.inr).toBeLessThan(LIMITS.inrPerStory);
  expect(e.neurons).toBeLessThan(LIMITS.neuronsPerDay);
});
