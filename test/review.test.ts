import { introspectWorkflow } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Review } from "../src/shared/api.ts";
import { LIMITS } from "../src/worker/config.ts";
import app from "../src/worker/index.ts";
import { makeStory } from "../src/worker/pipeline/story.ts";
import { progress, startStory, storyContext } from "../src/worker/stories.ts";
import { runSeed } from "./setup.ts";

const HI = "godaan-hi-IN", BN = "godaan-bn-IN", bindings = { ...env, ADMIN_TOKEN: "t" };
const call = async (path: string, method = "GET", body?: unknown) => {
  const r = await app.request(`/api/admin/${path}`, { method, headers: { authorization: "Bearer t", "content-type": "application/json" }, ...(body !== undefined && { body: JSON.stringify(body) }) }, bindings);
  return { status: r.status, json: (await r.json()) as any };
};
const read = async (id = HI): Promise<Review> => (await call(`reviews/${id}`)).json;
const change = (version: number, c: unknown, id = HI) => call(`reviews/${id}`, "PUT", { version, change: c });
const row = (id = HI) => env.DB.prepare("SELECT status, review, draft_version AS version FROM stories WHERE id = ?").bind(id).first<{ status: string; review: string | null; version: number }>();
const until = (id: string, want: object) => vi.waitFor(async () => expect(await row(id)).toMatchObject(want), { timeout: 8_000, interval: 20 });
const paid = async () => Object.fromEntries((await env.DB.prepare("SELECT operation, count(*) AS n FROM usage GROUP BY 1").all<{ operation: string; n: number }>()).results.map(r => [r.operation, r.n]));

beforeEach(async () => {
  await env.DB.batch(["notifications", "requests", "passages", "flashcards", "jobs", "scenes", "usage", "provider_cache", "stories"].map(t => env.DB.prepare(`DELETE FROM ${t}`)));
  await runSeed();
});
const quick = async () => { const w = await introspectWorkflow(env.STORY); await w.modifyAll(async m => { await m.disableRetryDelays(); }); return w; };
const written = async () => { await startStory(env, "godaan", "hi-IN", { review: true }); await until(HI, { review: "waiting" }); };

describe("approval", () => {
  it("stops after writing, draws and records nothing, then uses the corrected text", async () => {
    await using _ = await quick();
    await written();
    expect(await row()).toMatchObject({ status: "pending", version: 1 });
    const before = await paid();
    expect([before.image, before.tts]).toEqual([undefined, undefined]);
    expect(await progress(env, "godaan", "hi-IN")).toMatchObject({ state: "making", step: "checking" });
    expect((await startStory(env, "godaan", "hi-IN")).state).toBe("review"); // a visitor cannot push it on
    expect((await startStory(env, "godaan", "hi-IN", { rerun: true, takeover: true })).state).toBe("review");

    const r = await read(), scene = r.draft.parts.story[0]!;
    expect((await call("reviews")).json.reviews).toEqual([{ id: HI, bookId: "godaan", language: "hi-IN", state: "waiting", book: "Godaan" }]);
    expect(scene.source).toContain("होरीराम ने दोनों बैलों को सानी-पानी देकर");
    expect(r).toMatchObject({ canRewrite: true, blockers: [], voiceInr: expect.closeTo(r.chars * 0.002, 1) });

    const narration = `${scene.narration} यह पंक्ति हाथ से जोड़ी गई है।`;
    const saved = await change(r.version, { part: "story", position: 1, title: "नया शीर्षक", narration });
    expect(saved).toMatchObject({ status: 200, json: { version: 2 } });
    expect(await change(1, { title: "पुराना" })).toMatchObject({ status: 422, json: { error: { message: expect.stringContaining("another page") } } });
    expect((await call(`reviews/${HI}/approve`, "POST", { version: 1 })).status).toBe(422); // not the text that was read
    expect((await paid()).tts).toBeUndefined();

    expect(await call(`reviews/${HI}/approve`, "POST", { version: 2 })).toEqual({ status: 200, json: { state: "started" } });
    await until(HI, { status: "ready", review: "approved" });
    const { manifest } = await (await app.request("/api/stories/godaan/hi-IN", {}, env)).json() as any;
    expect(manifest.parts.story[0].title).toBe("नया शीर्षक");
    expect(manifest.parts.story[0].subtitles.map((s: any) => s.text).join(" ")).toContain("हाथ से जोड़ी गई है");
    const after = await paid();
    expect([after.image, after.tts]).toEqual([8, 9]);
    expect(after["llm scene"]).toBe(before["llm scene"]); // nothing is written twice
    expect((await change(2, { title: "देर से" })).json.error.message).toContain("already approved");

    const extracts = () => env.DB.prepare("SELECT count(*) AS n FROM jobs WHERE stage LIKE 'extract:%'").first<number>("n"), had = await extracts();
    await startStory(env, "godaan", "hi-IN", { rerun: true });
    expect(had).toBeGreaterThan(0);
    expect(await extracts()).toBe(had); // reading plans need what was read from the book
    await until(HI, { status: "ready" });
    expect(await env.DB.prepare("SELECT title FROM scenes WHERE id = ?").bind(`${HI}/story/1`).first("title")).toBe("नया शीर्षक"); // a rerun keeps the corrections
  }, 20_000);

  it("holds back a translation too, beside its original, and waits for the original's approval first", async () => {
    await using _ = await quick();
    await env.DB.prepare("INSERT INTO stories (id, book_id, language, review) VALUES (?, 'godaan', 'hi-IN', 'wanted'), (?, 'godaan', 'bn-IN', 'wanted')").bind(HI, BN).run();
    expect((await startStory(env, "godaan", "bn-IN")).state).toBe("waiting");
    await until(HI, { review: "waiting" });
    expect(await progress(env, "godaan", "bn-IN")).toMatchObject({ state: "making", original: "hi-IN", step: "checking" });
    await call(`reviews/${HI}/approve`, "POST", { version: 1 });
    await until(BN, { review: "waiting" });
    const r = await read(BN), hi = await read(HI);
    expect(r.draft.parts.story[2]!.source).toBe(hi.draft.parts.story[2]!.narration);
    expect(r).toMatchObject({ canRewrite: false, draft: { originalTitle: hi.draft.title } });
    expect((await call(`reviews/${BN}/rewrite`, "POST", { version: 1, part: "story", position: 1, narration: "ক", note: "x" })).status).toBe(422);
    expect((await paid()).tts).toBe(9); // only the original has a voice
    await call(`reviews/${BN}/approve`, "POST", { version: 1 });
    await until(BN, { status: "ready" });
  }, 20_000);

  it("is always needed outside the sample version, and never without being asked for in it", async () => {
    await env.DB.prepare("INSERT INTO stories (id, book_id, language) VALUES (?, 'godaan', 'hi-IN')").bind(HI).run();
    expect(await storyContext(env, HI)).toMatchObject({ review: false, approved: false });
    expect(await storyContext({ ...env, PROVIDER_MODE: "live" } as unknown as Env, HI)).toMatchObject({ review: true, approved: false });
  });
  it("publishes nothing from the pipeline itself while a text is not approved", async () => {
    await env.DB.prepare("INSERT INTO stories (id, book_id, language, draft) VALUES (?, 'godaan', 'hi-IN', '{}')").bind(HI).run();
    const stages: string[] = [];
    const run = async (stage: string) => { stages.push(stage); throw new Error("stop"); };
    await expect(makeStory({ ...(await storyContext(env, HI)), review: true }, { run } as any)).rejects.toThrow("stop");
    expect(stages).toEqual(["source"]);
  });
  it("starts over on request, with a new text to approve", async () => {
    await using _ = await quick();
    await written();
    await change(1, { title: "मेरा शीर्षक" });
    await startStory(env, "godaan", "hi-IN", { fresh: true, review: true });
    await until(HI, { review: "waiting", version: 3 });
    expect((await read()).draft.title).toBe("गोदान: पहला अध्याय");
  }, 15_000);
});

describe("corrections", () => {
  it("are checked on the server", async () => {
    await using _ = await quick();
    await written();
    const { narration, title } = (await read()).draft.parts.story[0]!, scene = { part: "story", position: 1, title, narration };
    for (const bad of [{ ...scene, narration: " " }, { ...scene, narration: "क".repeat(LIMITS.narrationCharsPerScene + 1) }, { ...scene, position: 99 }, { ...scene, part: "x" }, { card: 9, remove: true }, { title: "" }, {}, null,
      { card: 1, question: "क्यों?", answer: "आलोचक ऐसा कहते हैं।", reasoning: "कारण" }])
      expect((await change(1, bad)).status, JSON.stringify(bad).slice(0, 60)).toBe(422);
    const r = (await change(1, { ...scene, narration: `${narration} “यह पुस्तक में नहीं है” he said` })).json as Review;
    expect(r.draft.parts.story[0]!.problems.join()).toMatch(/said.*not in the passage/s);
    const cards = r.draft.cards.length;
    expect((await change(2, { card: 1, remove: true })).json.draft.cards).toHaveLength(cards - 1);
    expect((await row())!.version).toBe(3);
    // Many long scenes pass one by one, but not together.
    for (let i = 1; i <= 6; i++) await change(2 + i, { part: "story", position: i, title, narration: "गाय चली। ".repeat(270).trim() });
    expect((await read()).blockers.join()).toContain(`The limit is ${LIMITS.narrationCharsPerStory}`);
    expect((await call(`reviews/${HI}/approve`, "POST", { version: 9 })).status).toBe(422);
    expect((await row())!.review).toBe("waiting");
  }, 15_000);
  it("can come from the model, but only a person saves them", async () => {
    await using _ = await quick();
    await written();
    const { narration } = (await read()).draft.parts.story[1]!;
    const ask = { version: 1, part: "story", position: 2, narration, note: "छोटा करो" };
    const r = await call(`reviews/${HI}/rewrite`, "POST", ask);
    expect(r).toMatchObject({ status: 200, json: { problems: [] } });
    expect(r.json.narration).not.toBe(narration);
    expect((await read()).draft.parts.story[1]!.narration).toBe(narration);
    expect((await call(`reviews/${HI}/rewrite`, "POST", { ...ask, note: "" })).status).toBe(422);
  }, 15_000);
});
