import { introspectWorkflow } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Draft, Manifest, Review } from "../src/shared/api.ts";
import { LIMITS, PRICES, estimateRun } from "../src/worker/config.ts";
import html from "../src/worker/fixtures/godaan-1.html?raw";
import app from "../src/worker/index.ts";
import { askPrism, askSecond, bookAround, relevant } from "../src/worker/pipeline/compare.ts";
import { Fatal, NotCharged, Paused, Unproofread } from "../src/worker/pipeline/errors.ts";
import { type RunUnit, unit } from "../src/worker/pipeline/jobs.ts";
import { checkScanned, joinPages } from "../src/worker/pipeline/scans.ts";
import { makeStory } from "../src/worker/pipeline/story.ts";
import { createStudio } from "../src/worker/pipeline/studio.ts";
import { heardSubtitles, subtitles } from "../src/worker/pipeline/text.ts";
import { mockProviders } from "../src/worker/providers/mock.ts";
import { cutAudio, mp3DurationMs } from "../src/worker/providers/mp3.ts";
import { sarvam } from "../src/worker/providers/sarvam.ts";
import type { Providers, Word } from "../src/worker/providers/types.ts";
import { cleanWikisource } from "../src/worker/sources.ts";
import { MemoryFileStore } from "../src/worker/storage.ts";
import { estimate, startStory, storyContext } from "../src/worker/stories.ts";
import { textSource } from "../src/worker/text-source.ts";
import { runSeed } from "./setup.ts";

// Nothing here reaches the network: every answer is shaped like the ones in Sarvam's and Wikimedia's docs.
const ID = "godaan-hi-IN", CHAPTER = cleanWikisource(html).text;
beforeEach(async () => {
  await env.DB.batch(["notifications", "requests", "passages", "flashcards", "jobs", "scenes", "usage", "provider_cache", "stories"].map(t => env.DB.prepare(`DELETE FROM ${t}`)));
  await runSeed();
  await env.DB.prepare("INSERT INTO stories (id, book_id, language) VALUES (?, 'godaan', 'hi-IN')").bind(ID).run();
});
afterEach(() => { vi.restoreAllMocks(); });

const answering = (...answers: (() => Response)[]) => vi.fn(async (_url: string, _init: RequestInit) => (answers.length > 1 ? answers.shift()! : answers[0]!)());
const spent = (operation: string) => env.DB.prepare("SELECT coalesce(sum(amount), 0) AS n FROM usage WHERE operation = ?").bind(operation).first<number>("n");
function setup(change: (p: Providers) => void = () => {}, limits = {}) {
  const providers = mockProviders(), files = new MemoryFileStore();
  change(providers);
  const studio = createStudio({ db: env.DB, files, providers, mode: "mock", storyId: ID, limits });
  const go = async () => (await makeStory(await storyContext(env, ID), { db: env.DB, files, source: providers.source, studio, run: ((stage, work) => unit(env.DB, ID, stage, work)) as RunUnit }))!;
  return { providers, files, studio, go };
}
const draft = async () => JSON.parse((await env.DB.prepare("SELECT draft FROM stories WHERE id = ?").bind(ID).first<string>("draft"))!) as Draft;
const stages = async (like: string) => (await env.DB.prepare("SELECT stage FROM jobs WHERE stage LIKE ? AND status = 'done' ORDER BY rowid").bind(like).all<{ stage: string }>()).results.map(r => r.stage);
const mp3 = (frames: number) => { const d = new Uint8Array(frames * 192); for (let i = 0; i < frames; i++) d.set([0xff, 0xf3, 0x84, 0xc4], i * 192); return d; };

describe("subtitles from the recording", () => {
  const text = "होरी चला। धनिया देखती रही। फिर गाय आई।";
  /** Every word a second long, and the second sentence after a pause of three seconds. */
  const words: Word[] = text.split(" ").map((t, i) => ({ text: t.replace("।", ""), startMs: i * 1_000 + (i > 1 ? 3_000 : 0), endMs: (i + 1) * 1_000 + (i > 1 ? 3_000 : 0) }));
  it("start each sentence when it is heard", () => {
    const s = heardSubtitles(text, 12_000, words)!;
    expect(s.map(x => x.text)).toEqual(subtitles(text, 1).map(x => x.text));
    expect(s.map(x => x.startMs)).toEqual([0, 5_000, 8_000]);
    expect(s.map(x => x.endMs)).toEqual([5_000, 8_000, 12_000]);
  });
  it("place a word that was heard wrongly between its neighbours, and keep our spelling", () => {
    const s = heardSubtitles(text, 12_000, words.map((w, i) => (i === 5 ? { ...w, text: "सिर" } : w)))!;
    expect(s[2]).toMatchObject({ text: "फिर गाय आई।", startMs: 8_000 });
    expect(heardSubtitles(text, 12_000, words.filter((_, i) => i !== 5))![2]!.startMs).toBe(8_000);
  });
  it("fall back when too little was recognised", () => {
    expect(heardSubtitles(text, 12_000, [])).toBeNull();
    expect(heardSubtitles(text, 12_000, words.map((w, i) => (i > 1 ? { ...w, text: "x" } : w)))).toBeNull();
    expect(heardSubtitles("।", 1_000, words)).toBeNull();
  });
  it("hear a long recording in parts of under 30 seconds that add up to the whole", () => {
    const whole = { data: mp3(2_500), contentType: "audio/mpeg" }, parts = [0, 20_000, 40_000].map(from => cutAudio(whole, from, from + 20_000));
    expect(parts.map(p => mp3DurationMs(p.data)).every(ms => Math.abs(ms - 20_000) <= 48)).toBe(true);
    expect(parts.reduce((n, p) => n + p.data.length, 0)).toBe(whole.data.length);
  });
  it("reach the player, cost what was heard, and are heard once", async () => {
    const { go, providers } = setup(), listen = vi.spyOn(providers.listener, "listen");
    const m: Manifest = await go(), scene = m.parts.story[0]!;
    expect(scene.subtitles.at(-1)!.endMs).toBe(scene.durationMs);
    for (const s of scene.subtitles) expect(s.endMs).toBeGreaterThan(s.startMs);
    const all = [...m.parts.story, ...m.parts.teaser], calls = listen.mock.calls.length;
    expect(calls).toBe(all.reduce((n, x) => n + Math.ceil(x.durationMs / 28_000), 0));
    expect(await spent("listen")).toBeGreaterThanOrEqual(all.reduce((n, x) => n + x.durationMs / 1_000, 0) * PRICES.listenSecond);
    await env.DB.prepare("DELETE FROM jobs").run();
    expect(await go()).toEqual(m);
    expect(listen).toHaveBeenCalledTimes(calls);
  });
  it("never stop a story: without Saaras they are timed by length", async () => {
    const { go, providers } = setup(p => { p.listener.listen = async () => { throw new Error("down"); }; }), listen = vi.spyOn(providers.listener, "listen");
    const { parts } = await go(), x = parts.story[1]!;
    expect(x.subtitles).toEqual(subtitles((await draft()).parts.story[1]!.narration, x.durationMs));
    expect(listen).toHaveBeenCalledTimes(1); // and it isn't asked again for every recording
  });
  it("are left out when the budget is used up, but wait for the next day like everything else", async () => {
    const used = (n: number, story: string | null) => env.DB.prepare("INSERT INTO usage (provider, operation, unit, amount, story_id) VALUES ('mock', 'other', 'inr', ?, ?)").bind(n, story).run();
    const { go, providers } = setup(p => { const real = p.tts.speak; let n = 0; p.tts.speak = async (...a) => { if (++n === 9) await used(LIMITS.inrPerStory, ID); return real(...a); }; });
    expect((await go()).parts.story).toHaveLength(8);
    expect(vi.spyOn(providers.listener, "listen")).not.toHaveBeenCalled();
    await env.DB.prepare("DELETE FROM usage").run();
    const other = setup(undefined, { inrPerDay: 0 });
    await expect(other.studio.decide({ state: {}, questions: { a: "?" } })).rejects.toMatchObject({ resumeAt: expect.stringMatching(/T00:00:00/) });
  });
});

describe("a second pair of eyes", () => {
  const pair = { book: "सुबह हुई। धनिया ने होरी को लाठी दी और वह चल पड़ा। रास्ते में भोला मिला।", narration: "होरी ने धनिया को लाठी दी और वह चल पड़ी।" };
  const mistake = { retelling: "होरी ने धनिया को लाठी दी", book: "धनिया ने होरी को लाठी दी", why: "Dhaniya gives the stick.", contradicted: true };
  const finding = { ...mistake, near: pair.book };
  const second = (mistakes: unknown) => setup(p => { p.second.complete = async () => ({ text: JSON.stringify({ mistakes }), inputTokens: 10, outputTokens: 10 }); }).studio;
  it("asks Prism, the way its docs say, whether each finding holds up beside the book", async () => {
    const noul = (n: number) => ({ type: "noul", noul: n });
    const f = answering(() => Response.json({ model: "sarvam-prism", answers: { inside: noul(0.1), hurtful: noul(0.7), f0: noul(0.55), f1: noul(0.65) }, usage: { input_tokens: 1_000, output_tokens: 0 } }));
    const { studio } = setup(p => { p.decider = sarvam("key", f).decider; });
    expect(await askPrism(studio, pair.narration, [finding, { ...finding, why: "Not really." }])).toEqual(["“होरी ने धनिया को लाठी दी”: Dhaniya gives the stick. The book says “धनिया ने होरी को लाठी दी”.", "May demean a community"]);
    const [url, init] = f.mock.calls[0]!, body = JSON.parse(init.body as string);
    expect([url, body.model, body.state.retelling]).toEqual(["https://api.sarvam.ai/v2/systemone", "sarvam-prism", pair.narration]);
    expect(body.questions.f0).toEqual({ type: "noul", instructions: { question: expect.any(String), book: pair.book, sentence: mistake.retelling } });
    expect(Object.keys(body).sort()).toEqual(["model", "questions", "state"]); // anything else is refused
    expect(await spent("decide")).toBeCloseTo(1_000 * PRICES.decideInput);
  });
  it("asks another company's model through Token Factory, at that model's price", async () => {
    const f = answering(() => Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ mistakes: [mistake] }) } }], usage: { prompt_tokens: 1_000, completion_tokens: 100 } }));
    const { studio } = setup(p => { p.second = sarvam("key", f).second; });
    expect(await askSecond(studio, pair)).toEqual([{ retelling: mistake.retelling, book: mistake.book, why: mistake.why, near: pair.book }]);
    expect(JSON.parse(f.mock.calls[0]![1].body as string)).toMatchObject({ model: "deepseekv4.1-flash-1214", reasoning_effort: "none" });
    expect(await spent("second compare")).toBeCloseTo(1_000 * PRICES.secondInput + 100 * PRICES.secondOutput);
  });
  it("believes the second model only if it shows both places, and they contradict", async () => {
    expect(await askSecond(second([{ ...mistake, book: "धनिया ने गाय बेच दी थी" }, { ...mistake, retelling: "होरी राजा बन गया था" }, { ...mistake, why: " " }, { ...mistake, contradicted: false }]), pair)).toEqual([]);
    await expect(askSecond(second("none"), { ...pair, book: "x" })).rejects.toThrow("no list");
  });
  it("picks the parts of a long text that a scene is about, in the book's order", () => {
    const filler = (n: number) => `वह दिन भी बीत गया और कुछ नहीं हुआ ${n}। `.repeat(40), book = `${filler(1)}\nधनिया ने लाठी उठाई।\n${filler(2)}${filler(3)}${filler(4)}\nभोला गाय लेकर आया।\n${filler(5)}`;
    const some = relevant(book, "भोला गाय लाया, धनिया ने लाठी दी।", 4_000);
    expect(some.length).toBeLessThanOrEqual(4_000);
    expect(some.indexOf("धनिया ने लाठी")).toBeGreaterThan(-1);
    expect(some.indexOf("भोला गाय")).toBeGreaterThan(some.indexOf("धनिया ने लाठी"));
    expect(relevant("छोटा", "x", 100)).toBe("छोटा");
  });
  it("reads the book from the scene before to the scene after, chapters in number order", async () => {
    const add = (page: string, n: number, text: string) => env.DB.prepare("INSERT INTO passages VALUES (?, ?, ?, ?)").bind(ID, page, n, text);
    await env.DB.batch([add("10", 0, "दसवाँ अंत"), add("1", 0, "पहला अ"), add("2", 0, "दूसरा ब"), add("2", 1, "तीसरा स"), add("9/10", 0, "नौ दस"), add("9/2", 0, "नौ दो")]);
    const read = (sources: string[], i: number) => bookAround(env.DB, ID, sources, i);
    expect(await read(["पहला", "तीसरा", "नौ दस"], 1)).toBe("पहला अ\nदूसरा ब\nतीसरा स\nनौ दो\nनौ दस");
    expect(await read(["दूसरा", "नौ दो"], 0)).toBe("पहला अ\nदूसरा ब\nतीसरा स\nनौ दो");
    expect(await read(["दूसरा", "नौ दो"], 1)).toBe("दूसरा ब\nतीसरा स\nनौ दो\nनौ दस\nदसवाँ अंत");
    expect(await read(["दूसरा", "कहीं नहीं"], 1)).toBe("कहीं नहीं");
  });
  it("marks every scene as compared, and changes nothing itself", async () => {
    const plain = setup(), a = await plain.go();
    expect((await draft()).parts.story.map(x => x.flags)).toEqual(Array(8).fill([]));
    expect((await draft()).parts.teaser[0]!.flags).toBeUndefined();
    await env.DB.batch([...["jobs", "provider_cache"].map(t => env.DB.prepare(`DELETE FROM ${t}`)), env.DB.prepare("UPDATE stories SET draft = NULL")]);
    const b = await setup(p => { p.decider.decide = async ({ questions }) => ({ yes: Object.fromEntries(Object.keys(questions).map(q => [q, 1])), inputTokens: 1 }); }).go();
    expect((await draft()).parts.story[0]!.flags).toEqual(["May speak as a person in the story", "May demean a community"]);
    expect(b.parts.story.map(x => x.title)).toEqual(a.parts.story.map(x => x.title));
  });
  it("goes on with one checker when the other is down, and says so when both are", async () => {
    const down = async () => { throw new Error("down"); };
    await setup(p => { p.decider.decide = down; }).go();
    expect((await draft()).parts.story[0]!.flags).toEqual([expect.stringContaining("Only one of the two")]);
    await env.DB.batch([...["jobs", "provider_cache"].map(t => env.DB.prepare(`DELETE FROM ${t}`)), env.DB.prepare("UPDATE stories SET draft = NULL")]);
    await setup(p => { p.decider.decide = down; p.second.complete = down; }).go();
    expect((await draft()).parts.story[0]).not.toHaveProperty("flags");
  });
  it("can be asked again for a corrected scene", async () => {
    await using workflow = await introspectWorkflow(env.STORY);
    await workflow.modifyAll(async m => { await m.disableRetryDelays(); });
    await startStory(env, "godaan", "hi-IN", { review: true });
    await vi.waitFor(async () => expect(await env.DB.prepare("SELECT review FROM stories WHERE id = ?").bind(ID).first("review")).toBe("waiting"), { timeout: 8_000, interval: 20 });
    const call = async (path: string, method: string, body: unknown) => {
      const r = await app.request(`/api/admin/reviews/${ID}${path}`, { method, headers: { authorization: "Bearer t", "content-type": "application/json" }, body: JSON.stringify(body) }, { ...env, ADMIN_TOKEN: "t" });
      return { status: r.status, json: await r.json() as Review };
    };
    const { title, narration } = (await draft()).parts.story[0]!, scene = { part: "story", position: 1, title };
    expect((await call("", "PUT", { version: 1, change: { ...scene, title: "नया", narration } })).json.draft.parts.story[0]!.flags).toEqual([]); // the text is the same
    expect((await call("", "PUT", { version: 2, change: { ...scene, narration: `${narration} यह नमूने का बदला हुआ रूप है।` } })).json.draft.parts.story[0]).not.toHaveProperty("flags");
    const r = await call("/compare", "POST", { version: 3, part: "story", position: 1 });
    expect(r).toMatchObject({ status: 200, json: { version: 4 } });
    expect(r.json.draft.parts.story[0]!.flags).toEqual([expect.stringContaining("The book begins in another way.")]);
    expect((await draft()).parts.story[0]!.flags).toHaveLength(1);
    for (const bad of [{ version: 1, part: "story", position: 1 }, { version: 4, part: "teaser", position: 1 }, { version: 4, part: "story", position: 99 }]) expect((await call("/compare", "POST", bad)).status).toBe(422);
  }, 15_000);
});

describe("chapters nobody has proofread", () => {
  const leaf = (n: number, grade: number) => `<span class="pagenum" data-page-name="पृष्ठ:क &amp; ख.pdf/${n}" data-page-quality="${grade}"></span>`;
  const page = (...grades: number[]) => `<div>${grades.map((g, i) => leaf(i + 1, g)).join("")}<p>${"होरी ने कहा। ".repeat(50)}</p></div>`;
  const thumb = (n: number) => `//thumb.wikimedia.org/a/b.pdf/page${n}-500px-b.pdf.jpg?utm=x`;
  const wiki = (body: string, pictures = true) => async (url: string) => {
    const q = new URL(url).searchParams;
    if (q.get("action") === "parse") return { parse: { text: { "*": body } } };
    return { query: { pages: Object.fromEntries(q.get("titles")!.split("|").map((title, i) => [i, { title, ...(pictures && { imagesforpage: { thumbnail: thumb(Number(title.split("/")[1])) } }) }])) } };
  };
  const read = (body: string, pictures?: boolean) => textSource(env.DB, { fetch: async () => new Response("no") }, wiki(body, pictures)).text("godaan", "1").catch(e => e);
  it("come with large pictures of their pages, named by Wikisource", async () => {
    const e = await read(page(3, 1));
    expect(e).toBeInstanceOf(Unproofread);
    expect(e.scans).toEqual([1, 2].map(n => `https://thumb.wikimedia.org/a/b.pdf/page${n}-1920px-b.pdf.jpg`));
    expect((await read(page(1), false)).scans).toEqual([]); // one picture missing would be a hole in the story
    expect(await read(page(3, 0, 4))).toContain("होरी"); // grade 0 is an empty page
  });
  it("are fetched only from Wikimedia, and only as pictures", async () => {
    const f = answering(() => new Response("x", { headers: { "content-type": "image/jpeg" } }), () => new Response("<html>", { headers: { "content-type": "text/html" } }));
    const s = textSource(env.DB, { fetch: async () => new Response("no") }, wiki(""), f);
    for (const url of ["https://evil.example/a.jpg", "http://thumb.wikimedia.org/a.jpg", "https://wikimedia.org.evil.example/a.jpg"]) await expect(s.scan(url)).rejects.toThrow("isn't on Wikimedia");
    expect(f).not.toHaveBeenCalled();
    expect((await s.scan("https://thumb.wikimedia.org/a.jpg")).contentType).toBe("image/jpeg");
    await expect(s.scan("https://thumb.wikimedia.org/a.jpg")).rejects.toThrow("isn't a picture");
  });
  it("are read by Document AI: start a job, ask until it is done, keep only the story", async () => {
    const block = (text: string, layout_tag: string, reading_order: number) => ({ text, layout_tag, reading_order });
    const f = answering(
      () => Response.json({ job_id: "j1", status: "pending", run_id: "r" }), () => Response.json({ job_id: "j1", status: "running" }), () => Response.json({ job_id: "j1", status: "completed" }),
      () => Response.json({ status: "completed", documents: [
        { filename: "002.jpg", pages: [{ page_num: 1, blocks: [block("दूसरा", "paragraph", 1)] }] },
        { filename: "001.jpg", pages: [{ page_num: 1, blocks: [block("७", "page-number", 3), block("पहला", "paragraph", 2), block("गोदान", "header", 1)] }] },
      ] }), () => Response.json({ status: "partially_completed" }));
    const { reader } = sarvam("key", f), pages = [1, 2].map(n => ({ data: new Uint8Array([n]), contentType: "image/jpeg" }));
    expect(await reader.start(pages, "hi-IN", "same")).toBe("j1");
    const [url, init] = f.mock.calls[0]!, form = init.body as FormData;
    expect([url, (init.headers as Record<string, string>)["idempotency-key"], form.get("language"), form.getAll("file").map(x => (x as File).name)]).toEqual(["https://api.sarvam.ai/doc-ai/v1/job/parse", "same", "hi-IN", ["001.jpg", "002.jpg"]]);
    expect(await reader.result("j1")).toBeNull();
    expect(await reader.result("j1")).toEqual(["पहला", "दूसरा"]);
    await expect(reader.result("j1")).rejects.toThrow(Fatal);
  });
  it("explains Document AI's errors, whose shape differs", async () => {
    const e = await sarvam("key", answering(() => Response.json({ code: "MODEL_INVALID", message: "why", error: true }, { status: 400 }))).reader.start([], "hi-IN", "x").catch(x => x);
    expect(e).toBeInstanceOf(Fatal);
    expect(e.message).toContain("MODEL_INVALID why");
    await expect(sarvam("key", answering(() => Response.json({ code: "x" }, { status: 402 }))).reader.result("j")).rejects.toThrow(Paused);
  });
  it("pay once, however often they have to be asked for", async () => {
    let asked = 0;
    const { studio, providers, files } = setup(p => { const real = p.reader.result; p.reader.result = async j => (++asked < 3 ? null : real(j)); }), start = vi.spyOn(providers.reader, "start");
    await files.put("scans/a", CHAPTER.slice(0, 500), "image/jpeg");
    const ask = () => studio.read([{ key: "scans/a", contentType: "image/jpeg" }], "hi-IN", t => t.join());
    for (let i = 0; i < 2; i++) await expect(ask()).rejects.toThrow(NotCharged);
    expect(await ask()).toBe(await ask());
    expect([start.mock.calls.length, asked, await spent("read")]).toEqual([1, 3, PRICES.scannedPage]);
  });
  it("must look like pages of the book", () => {
    const fine = "होरी ने गाय को देखा और मन ही मन प्रसन्न हुआ। ".repeat(12);
    expect(joinPages(["पहला आधा", "", "वाक्य।", "नया।"])).toBe("पहला आधा वाक्य।\nनया।");
    expect(checkScanned([fine, fine], 2, "hi-IN")).toContain("होरी");
    expect(() => checkScanned([fine], 2, "hi-IN")).toThrow("1 came back");
    expect(() => checkScanned(["होरी"], 1, "hi-IN")).toThrow("Too little");
    expect(() => checkScanned(["The scan was read as English text. ".repeat(20)], 1, "hi-IN")).toThrow("language");
  });
  // The sample reader takes the text itself for a picture.
  const scanned = (count: number) => (p: Providers) => {
    const size = Math.ceil(CHAPTER.length / count), urls = Array.from({ length: count }, (_, i) => `https://thumb.wikimedia.org/${i}`);
    p.source.text = async () => { throw new Unproofread("not proofread", urls); };
    p.source.scan = async url => { const i = Number(url.split("/").at(-1)); return { data: new TextEncoder().encode(CHAPTER.slice(i * size, (i + 1) * size)), contentType: "image/jpeg" }; };
  };
  it("become a story like any other, with the passages marked for the person who checks them", async () => {
    await setup(scanned(12)).go();
    expect((await stages("scan:%")).length).toBe(12);
    expect(await stages("read:%")).toEqual(["read:1/1", "read:1/2"]);
    expect(await spent("read")).toBe(12 * PRICES.scannedPage);
    expect((await draft()).parts.story.every(x => x.scanned)).toBe(true);
    expect(await env.DB.prepare("SELECT count(DISTINCT page) AS n FROM passages WHERE story_id = ?").bind(ID).first("n")).toBe(2);
  });
  it("are turned down before anything is paid for if they are too many", async () => {
    await expect(setup(scanned(200)).go()).rejects.toThrow(/200 scanned pages would cost more/);
    expect(await env.DB.prepare("SELECT count(*) AS n FROM usage").first("n")).toBe(0);
    expect(estimateRun(100_000, 100).inr).toBeGreaterThan(LIMITS.inrPerStory);
  });
  it("count in the estimate of a book nobody has read yet", async () => {
    const live = { ...env, PROVIDER_MODE: "live", SARVAM_API_KEY: "k", AI: {} } as unknown as Env;
    const known = (await estimate(live, "devdas", "bn-IN")).inr;
    expect(known).toBeLessThan(LIMITS.inrPerStory);
    await env.DB.prepare("UPDATE books SET text_chars = NULL WHERE id = 'devdas'").run();
    expect((await estimate(live, "devdas", "bn-IN")).inr).toBe(LIMITS.inrPerStory);
  });
});
