import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/worker/index.ts";
import { LIMITS, PRICES } from "../src/worker/config.ts";
import { NotCharged } from "../src/worker/pipeline/errors.ts";
import { type RunUnit, unit } from "../src/worker/pipeline/jobs.ts";
import { makeStory } from "../src/worker/pipeline/story.ts";
import { createStudio } from "../src/worker/pipeline/studio.ts";
import { mockProviders } from "../src/worker/providers/mock.ts";
import { sarvam } from "../src/worker/providers/sarvam.ts";
import { TALK_AGENT, parseAgent, talker } from "../src/worker/providers/talker.ts";
import { storyContext } from "../src/worker/stories.ts";
import { R2FileStore } from "../src/worker/storage.ts";
import { runSeed, visitor } from "./setup.ts";

const DICTATE = "/stories/godaan/hi-IN/dictate", TALK = "/stories/godaan/hi-IN/talk";
const call = async (path: string, { method = "POST", body, type, cookie, bindings = {} }: { method?: string; body?: BodyInit; type?: string; cookie?: string; bindings?: object } = {}) => {
  const r = await app.request(`/api${path}`, { method, headers: { ...(type && { "content-type": type }), ...(cookie && { cookie }) }, body: method === "GET" ? undefined : body }, { ...env, ...bindings });
  return { status: r.status, json: (await r.json()) as any };
};
const say = async (cookie?: string, bindings = {}) => call(DICTATE, { body: new Uint8Array([1, 2, 3]), type: "audio/webm;codecs=opus", cookie: cookie ?? (await visitor()).cookie, bindings });
const ring = async (cookie?: string, bindings = {}) => call(TALK, { body: "{}", type: "application/json", cookie: cookie ?? (await visitor()).cookie, bindings });
const uses = () => env.DB.prepare("SELECT count(*) AS n FROM voice_uses").first("n");
const spent = async (operation: string) => (await env.DB.prepare("SELECT amount, story_id FROM usage WHERE operation = ? ORDER BY id").bind(operation).all<{ amount: number; story_id: string | null }>()).results;
const used = (user: string | null, kind: string, n: number, ago = "-0 days") => env.DB.batch(Array.from({ length: n }, () => env.DB.prepare("INSERT INTO voice_uses (id, user_id, kind, created_at) VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?))").bind(crypto.randomUUID(), user, kind, ago)));
/** The live site with everything set, and Sarvam's answers made up. */
const LIVE = { PROVIDER_MODE: "live", SARVAM_API_KEY: "key", AI: { run: async () => { throw new Error("no pictures here"); } }, TURNSTILE_SITE_KEY: "s", TURNSTILE_SECRET: "t", SARVAM_TALK_AGENT: "org/ws/app/3", SARVAM_TALK_BOOKS: "devdas, godaan" };
const answering = (make: () => Response) => { const f = vi.fn(async (_url: string, _init: RequestInit) => make()); vi.stubGlobal("fetch", f); return f; };

beforeEach(async () => {
  await env.DB.batch(["voice_uses", "feedback", "flashcards", "jobs", "scenes", "passages", "usage", "provider_cache", "stories", "users"].map(t => env.DB.prepare(`DELETE FROM ${t}`)));
  await runSeed();
  const id = "godaan-hi-IN", providers = mockProviders(), files = new R2FileStore(env.FILES);
  await env.DB.prepare("INSERT INTO stories (id, book_id, language) VALUES (?, 'godaan', 'hi-IN')").bind(id).run();
  const run: RunUnit = (stage, work) => unit(env.DB, id, stage, work);
  await makeStory(await storyContext(env, id), { db: env.DB, files, source: providers.source, run, studio: createStudio({ db: env.DB, files, providers, mode: "mock", storyId: id }) });
  await env.DB.prepare("DELETE FROM usage").run();
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("Dictate", () => {
  const audio = { data: new Uint8Array([1, 2]), contentType: "audio/mp4" };
  it("is asked as documented, and says what is paid for", async () => {
    const f = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ text: "वाह", transcript: "x", degraded: null, usage: { audio_duration_s: 12.5 } }));
    expect(await sarvam("key", f).dictation.write(audio)).toEqual({ text: "वाह", seconds: 12.5 });
    const [url, init] = f.mock.calls[0]!, form = init.body as FormData;
    expect([url, init.method, (init.headers as Record<string, string>)["api-subscription-key"]]).toEqual(["https://api.sarvam.ai/v2/dictate", "POST", "key"]);
    expect([...form.keys()]).toEqual(["file"]); // an empty or unknown field is refused
    expect((form.get("file") as File).type).toBe("audio/mp4");
  });
  it("is free when only the plain transcript came back", async () => {
    const f = async () => Response.json({ text: "raw", degraded: "llm_timeout", usage: { audio_duration_s: 9 } });
    expect(await sarvam("key", f).dictation.write(audio)).toEqual({ text: "raw", seconds: 0 });
  });
});

describe("spoken feedback", () => {
  it("comes back as text, is paid for by its length, and is kept nowhere", async () => {
    const r = await say();
    expect([r.status, r.json.text]).toEqual([200, expect.stringMatching(/^Sample text/)]);
    const [row] = await spent("dictate");
    expect(row!.story_id).toBeNull();
    expect(row!.amount).toBeCloseTo(5 * PRICES.dictateSecond);
    const kept = await env.DB.batch(["feedback", "provider_cache", "voice_uses"].map(t => env.DB.prepare(`SELECT * FROM ${t}`)));
    expect(JSON.stringify(kept.map(k => k.results))).not.toContain("Sample text");
  });
  it("needs the bot check, a recording and a story", async () => {
    expect((await call(DICTATE, { body: new Uint8Array([1]), type: "audio/webm" })).json.error.code).toBe("check_needed");
    const { cookie } = await visitor();
    for (const type of ["application/json", "text/plain", "multipart/form-data", "audio/flac"]) expect((await call(DICTATE, { body: "x", type, cookie })).status, type).toBe(400);
    expect((await call(DICTATE, { body: new Uint8Array(), type: "audio/webm", cookie })).status).toBe(400);
    expect((await call(DICTATE, { body: new Uint8Array(1_000_001), type: "audio/webm", cookie })).status).toBe(413);
    expect((await call("/stories/godaan/ta-IN/dictate", { body: new Uint8Array([1]), type: "audio/webm", cookie })).status).toBe(404);
    expect([await uses(), await spent("dictate")]).toEqual([0, []]);
  });
  it("stops at one person's limit and at everyone's", async () => {
    const me = await visitor();
    await used(me.id, "dictate", LIMITS.dictationsPerPerson - 1);
    const both = await Promise.all([say(me.cookie), say(me.cookie)]); // at the same moment
    expect(both.map(r => r.status).sort()).toEqual([200, 429]);
    expect(both.find(r => r.status === 429)!.json.error.message).toContain("You've used");
    expect((await say()).status).toBe(200); // someone else
    await used(null, "dictate", LIMITS.dictationsPerDay);
    expect((await say()).json.error.message).toContain("rest of today");
  });
  it("forgets yesterday's uses", async () => {
    const me = await visitor();
    await used(me.id, "dictate", 20, "-1 day");
    await used(me.id, "dictate", 20, "-3 days");
    expect((await say(me.cookie)).status).toBe(200);
    expect(await uses()).toBe(21);
  });
  it.each([
    ["busy", 429, 503, 0, 0], ["unreadable", 400, 422, 1, 0.25], ["broken", 500, 503, 1, 0.25], ["out of credits", 402, 429, 0, 0],
  ])("says so when Sarvam is %s", async (_, theirs, ours, counted, inr) => {
    answering(() => Response.json({ error: { message: "secret detail" } }, { status: theirs }));
    const r = await say(undefined, LIVE);
    expect([r.status, await uses()]).toEqual([ours, counted]);
    expect(r.json.error.message).not.toContain("secret detail");
    expect((await spent("dictate"))[0]!.amount).toBeCloseTo(inr);
  });
  it("stops when the day's money is used up", async () => {
    await env.DB.prepare("INSERT INTO usage (provider, operation, unit, amount) VALUES ('live', 'tts', 'inr', ?)").bind(LIMITS.inrPerDay).run();
    const f = answering(() => Response.json({}));
    expect((await say(undefined, LIVE)).status).toBe(429);
    expect([f.mock.calls.length, await uses()]).toEqual([0, 0]);
  });
});

describe("the voice agent", () => {
  it("is named by four parts, with a fixed version", () => {
    expect(parseAgent(" org/ws/app/3 ")).toEqual({ org: "org", workspace: "ws", app: "app", version: 3 });
    for (const bad of [undefined, "", "org/ws/app", "org/ws/app/latest", "org/ws/app/0", "org//app/1", "org/ws/app/1/2"]) expect(parseAgent(bad), String(bad)).toBeNull();
  });
  it("gives an address without giving away the key", async () => {
    const f = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ url: "wss://calls.test/x?sig=1", reference_id: "r1", extra: "no" }));
    expect(await talker("key", "org/ws/a b/3", f).open()).toEqual({ url: "wss://calls.test/x?sig=1", reference: "r1" });
    expect(f.mock.calls[0]![0]).toBe("https://apps.sarvam.ai/api/app-runtime/orgs/org/workspaces/ws/apps/a%20b/url?interaction_type=call&version=3");
    expect(f.mock.calls[0]![1].headers).toEqual({ "X-API-Key": "key" });
  });
  it.each([
    ["an address that isn't a call", () => Response.json({ url: "https://evil.test", reference_id: "r" })], ["no address", () => Response.json({})],
    ["something else", () => new Response("<html>")], ["an error", () => new Response("", { status: 404 })],
  ])("counts %s as a free failure", async (_, make) =>
    expect(talker("key", "o/w/a/1", async () => make()).open()).rejects.toBeInstanceOf(NotCharged));
  it("is told the rules, and the same length as we pay for", () => {
    const { instructions, greeting, settings } = TALK_AGENT;
    expect(greeting).toMatch(/AI reading companion, not \{\{author_name\}\}.*recorded/);
    for (const rule of [/only what the knowledge base says/, /Never make up a quote/, /nothing about the author/, /critics, scholars/, /website, a shop or a price/, /personal details/]) expect(instructions).toMatch(rule);
    expect(settings["Max call length"]).toContain(`${LIMITS.talkMinutes} minutes`);
    expect(settings.Voice).toContain("never a cloned one");
  });
});

describe("talking about a book", () => {
  it("is offered in the sample version, with a sample call", async () => {
    expect((await call(TALK, { method: "GET" })).json).toEqual({ minutes: LIMITS.talkMinutes });
    expect((await call("/stories/godaan/ta-IN/talk", { method: "GET" })).status).toBe(404);
    expect((await ring()).json).toEqual({ id: expect.any(String), line: null });
  });
  it("is offered live only when the agent, its book and the bot check are all there", async () => {
    const offered = async (change: object) => (await call(TALK, { method: "GET", bindings: { ...LIVE, ...change } })).status;
    expect(await offered({})).toBe(200);
    for (const change of [{ SARVAM_TALK_AGENT: undefined }, { SARVAM_TALK_AGENT: "org/ws/app" }, { SARVAM_TALK_BOOKS: "devdas" }, { SARVAM_TALK_BOOKS: undefined }, { TURNSTILE_SECRET: undefined }]) {
      expect(await offered(change), JSON.stringify(change)).toBe(404);
      expect((await ring(undefined, { ...LIVE, ...change })).status).toBe(404);
    }
  });
  it("books the longest call before it starts, outside the story's budget, and never shows the key", async () => {
    answering(() => Response.json({ url: "wss://calls.test/x", reference_id: "r1" }));
    const r = await ring(undefined, LIVE);
    expect(r.json).toEqual({ id: expect.any(String), line: { url: "wss://calls.test/x", reference: "r1" } });
    expect(JSON.stringify(r.json)).not.toContain("key");
    expect(await spent("talk")).toEqual([{ amount: (LIMITS.talkMinutes + 1) * 3.5, story_id: null }]);
  });
  it("uses the voice agents' own key when there is one", async () => {
    const f = answering(() => Response.json({ url: "wss://calls.test/x", reference_id: "r1" })), sent = () => (f.mock.calls.at(-1)![1].headers as Record<string, string>)["X-API-Key"];
    await ring(undefined, LIVE);
    expect(sent()).toBe("key");
    await ring(undefined, { ...LIVE, SARVAM_TALK_KEY: "talk key" });
    expect(sent()).toBe("talk key");
  });
  it("needs JSON and the bot check", async () => {
    expect((await call(TALK, { body: "{}", type: "application/json" })).json.error.code).toBe("check_needed");
    expect((await call(TALK, { body: "{}", type: "text/plain", cookie: (await visitor()).cookie })).status).toBe(400);
    expect(await uses()).toBe(0);
  });
  it("stops at one person's limit and at everyone's", async () => {
    const me = await visitor(), all = await Promise.all(Array.from({ length: LIMITS.talksPerPerson + 1 }, () => ring(me.cookie)));
    expect(all.map(r => r.status).sort()).toEqual([200, 200, 429]);
    await used(null, "talk", LIMITS.talksPerDay);
    expect((await ring()).json.error.message).toContain("All of today's");
    expect((await say(me.cookie)).status).toBe(200); // speaking has its own count
  });
  it("costs and counts nothing when no call could be opened", async () => {
    answering(() => new Response("", { status: 503 }));
    expect((await ring(undefined, LIVE)).status).toBe(503);
    expect([await uses(), await spent("talk")]).toEqual([0, [{ amount: 0, story_id: null }]]);
  });
  it("keeps the day's count when an account is deleted", async () => {
    const me = await visitor();
    await ring(me.cookie);
    await env.DB.prepare("DELETE FROM users WHERE id = ?").bind(me.id).run();
    expect(await env.DB.prepare("SELECT user_id, kind FROM voice_uses").first()).toEqual({ user_id: null, kind: "talk" });
  });
  it("gives the agent only what came from the book", async () => {
    vi.stubEnv("DEV", false);
    expect((await call("/admin/talk/godaan", { method: "GET" })).status).toBe(404); // admins only
    vi.stubEnv("DEV", true);
    const { text } = (await call("/admin/talk/godaan", { method: "GET" })).json as { text: string };
    const { results } = await env.DB.prepare("SELECT question, quote FROM flashcards").all<{ question: string; quote: string }>();
    for (const c of results) { expect(text).toContain(c.question); expect(text).toContain(`A line from the book: "${c.quote}"`); }
    expect(text).toContain("## What happens in each chapter");
    expect(text).not.toMatch(/https?:/);
    expect((await call("/admin/talk/gora", { method: "GET" })).status).toBe(404);
  });
});
