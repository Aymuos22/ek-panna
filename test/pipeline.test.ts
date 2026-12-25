import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import html from "../src/worker/fixtures/godaan-1.html?raw";
import * as sample from "../src/worker/fixtures/godaan.ts";
import { LIMITS, estimateRun } from "../src/worker/config.ts";
import { Fatal, Paused } from "../src/worker/pipeline/errors.ts";
import { type RunUnit, unit } from "../src/worker/pipeline/jobs.ts";
import { beginning, around, checkNarration, sceneRequest } from "../src/worker/pipeline/draft.ts";
import { checkPlan, makeStory, stretches, wholeBook } from "../src/worker/pipeline/story.ts";
import { createStudio } from "../src/worker/pipeline/studio.ts";
import { sentences, appearsIn, assertComplete, chunk, extractText, subtitles } from "../src/worker/pipeline/text.ts";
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
  const calls = {
    llm: vi.spyOn(providers.llm, "complete"), tts: vi.spyOn(providers.tts, "speak"), image: vi.spyOn(providers.images, "generate"),
    second: vi.spyOn(providers.second, "complete"), decide: vi.spyOn(providers.decider, "decide"), listen: vi.spyOn(providers.listener, "listen"), read: vi.spyOn(providers.reader, "start"),
  };
  const files = new MemoryFileStore();
  const go = async (wrap: (run: RunUnit) => RunUnit = r => r) => (await makeStory(await storyContext(env, ID), {
    db: env.DB, files, source: providers.source, run: wrap((stage, work) => unit(env.DB, ID, stage, work)),
    studio: createStudio({ db: env.DB, files, providers, mode: "mock", storyId: ID, limits }),
  }))!;
  const count = () => Object.values(calls).reduce((n, c) => n + c.mock.calls.length, 0);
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

describe("choosing the moments", () => {
  const story = { original: "hi-IN", sample: false }, moment = (eventId: string, title = "गाय") => ({ eventId, title, visual: "a cow" });
  const all = stretches(events).map(s => moment(s[0]!.id));
  it("keeps the book's order, once each, and only events that exist", () => {
    const plan = checkPlan({ title: "गोदान", moments: [...all].reverse().concat(all[2]!, moment("e999")) }, events, story);
    expect(plan.moments.map(m => m.eventId)).toEqual(all.map(m => m.eventId));
  });
  it("turns down a plan that is too thin or titled in another language", () => {
    expect(() => checkPlan({ title: "गोदान", moments: all.slice(0, 4) }, events, story)).toThrow("only 4");
    expect(() => checkPlan({ title: "गोदान", moments: [moment("e999")] }, events, story)).toThrow("no known event");
    expect(() => checkPlan({ title: "The Cow Deal", moments: all }, events, story)).toThrow("wrong language");
  });
  it("takes one from each part of the book, however many the model picks at the start", () => {
    expect(checkPlan({ title: "गोदान", moments: events.map(e => moment(e.id)) }, events, story).moments.map(m => m.eventId)).toEqual(all.map(m => m.eventId));
    expect(() => checkPlan({ title: "गोदान", moments: all.slice(0, -1) }, events, story)).toThrow("beginning or the end");
    const book = Array.from({ length: 35 }, (_, i) => ({ id: `e${i}`, text: "", quote: "" }));
    // What the first live plan of Godaan did: seven moments from the first third, then the death.
    expect(() => checkPlan({ title: "गोदान", moments: [0, 1, 2, 4, 7, 8, 9, 33].map(i => moment(`e${i}`)) }, book, story)).toThrow("usable moments");
  });
  it("fills in the parts of the book that the outline passed over", () => {
    const all = Array.from({ length: 250 }, (_, i) => ({ id: `e${i}`, text: "", quote: "", at: Math.floor(i / 5) }));
    // What the first live outline of Anandamath did: everything up to a third of the book, then the last quarter.
    const whole = wholeBook(all.filter(e => e.at < 16 || e.at > 36), all), parts = stretches(whole);
    expect(parts).toHaveLength(10);
    expect(parts.map(p => Math.floor(p[0]!.at! / 5))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(whole.map(e => e.at)).toEqual(whole.map(e => e.at).toSorted((a, b) => a! - b!));
  });
  it("gives the teaser only how a scene begins", () => {
    expect(beginning("एक वाक्य। दूसरा वाक्य। तीसरा वाक्य।", 24)).toBe("एक वाक्य। दूसरा वाक्य।");
    expect(beginning("एक बहुत लंबा वाक्य है।", 5)).toBe("एक बहुत लंबा वाक्य है।");
  });
});

describe("the passage behind a scene", () => {
  it("holds the quote and starts and ends between sentences", () => {
    for (const passage of chunk(text, LIMITS.chunkChars)) for (const e of events) {
      const found = around(passage, e.quote);
      expect(found !== null).toBe(appearsIn(passage, e.quote));
      if (!found) continue;
      expect(appearsIn(found.text, e.quote), e.quote).toBe(true);
      expect(found.text.length).toBeLessThanOrEqual(2_200);
      expect(found.text.length).toBeGreaterThan(1_000);
      const at = passage.indexOf(found.text);
      if (at > 0) expect(passage.slice(0, at).trimEnd()).toMatch(/[।.!?"”’'\n]$|[^\n]*$/);
      expect(found.text).toMatch(/[।.!?]["”’']?$|[^।]$/);
      expect(found.before.length).toBeLessThanOrEqual(300);
    }
  });
  it("stops short of the scenes next to it, unless too little would be left", () => {
    const line = (n: number) => `यह वाक्य संख्या ${n} है और इसमें कुछ होता है।`, passage = Array.from({ length: 80 }, (_, i) => line(i)).join(" ");
    const middle = around(passage, line(40), { earlier: line(28), later: line(55) })!;
    expect(middle.text.startsWith(line(29)) && middle.text.endsWith(line(54))).toBe(true);
    expect(middle.before.endsWith(line(28))).toBe(true);
    expect(around(passage, line(40), { earlier: line(39), later: line(41) })!.text).toBe(around(passage, line(40))!.text);
  });
  it("leaves off a sentence that the page breaks", () => {
    const passage = `${Array.from({ length: 30 }, (_, i) => `यह वाक्य संख्या ${i} है और इसमें कुछ होता है।`).join(" ")} सोभा बोला और होरी`;
    expect(around(passage, "यह वाक्य संख्या 25 है")!.text).toMatch(/होता है।$/);
  });
  it("is what the model is given, with the author as teller", () => {
    const r = sceneRequest({ author: "Premchand", bookTitle: "Godaan", language: "hi-IN", variant: 0 }, { title: "गाय", passage: "PASSAGE", before: "", notes: [], people: ["होरी"], first: true, last: false });
    expect(r.jsonSchema).toBeUndefined();
    expect(r.prompt).toContain("<passage>\nPASSAGE\n</passage>");
    expect(r.system).toMatch(/Devanagari script only[\s\S]*Premchand[\s\S]*not a person in the story/);
  });
});

describe("scene checks", () => {
  const passage = "होरी ने कहा -- राम-राम, भोला भाई! कहो क्या रंग-ढंग है।", fine = "होरी रास्ते में भोला से मिलता है और बड़े अपनेपन से उसका हाल पूछता है। भोला अपनी नई गायें लिए आ रहा है।";
  const check = (s: string, limit = 500) => checkNarration(s, passage, "hi-IN", limit).join("; ");
  it("passes plain retelling and exact quotes, whatever the punctuation", () => expect(check(`${fine} वह कहता है, “राम-राम भोला भाई, कहो क्या रंग-ढंग है”`)).toBe(""));
  it("points out made-up quotes, foreign words, and length", () => {
    expect(check(`${fine} वह कहता है, “मैं राजा बनूँगा”`)).toContain("not in the passage");
    expect(check(`${fine} होरी said कुछ`)).toContain("Not in Hindi: said");
    expect(check(fine, 50)).toContain("The limit is 50");
    expect(check("होरी।")).toContain("Almost empty");
  });
  it("points out sentences copied from the book", () => {
    const book = sentences(text).map(x => x.trim()).filter(x => x.length > 100 && !/["“‘'’”]/.test(x)).slice(0, 3);
    expect(book).toHaveLength(3);
    expect(checkNarration(book.join(" "), text, "hi-IN", 5_000).join()).toContain("3 sentences are copied");
    expect(checkNarration(book[0]!, text, "hi-IN", 5_000)).toEqual([]);
  });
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
  it("writes a faulty scene once more, keeps the better one, and leaves the rest to a person", async () => {
    const faulty = (times: number) => (p: Providers) => {
      const real = p.llm.complete; let left = times;
      p.llm.complete = async r => { const a = await real(r); return r.prompt.includes("Scene title: एक गाय की साध") && left-- > 0 ? { ...a, text: `${a.text} He said no.` } : a; };
    };
    const problems = async () => JSON.parse((await env.DB.prepare("SELECT draft FROM stories").first<string>("draft"))!).parts.story.map((x: any) => x.problems.length);
    const once = setup(faulty(1));
    await once.go();
    expect(once.calls.llm.mock.calls.filter(([r]) => r.task === "scene")).toHaveLength(9);
    expect(once.calls.llm.mock.calls.some(([r]) => r.prompt.includes("Write it again with this change: Not in Hindi: He, said, no"))).toBe(true);
    expect(await problems()).toEqual(Array(8).fill(0));
    await env.DB.batch([...["jobs", "provider_cache"].map(t => env.DB.prepare(`DELETE FROM ${t}`)), env.DB.prepare("UPDATE stories SET draft = NULL")]);
    await setup(faulty(2)).go();
    expect(await problems()).toEqual([0, 0, 0, 1, 0, 0, 0, 0]);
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
  expect(e.inr).toBeLessThanOrEqual(LIMITS.inrPerStory);
  expect(e.neurons).toBeLessThan(LIMITS.neuronsPerDay);
});
