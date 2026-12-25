import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Book } from "../src/shared/api.ts";
import { findBook } from "../src/worker/books.ts";
import { LIMITS, PRICES } from "../src/worker/config.ts";
import app from "../src/worker/index.ts";
import { type RunUnit, unit } from "../src/worker/pipeline/jobs.ts";
import { makeStory } from "../src/worker/pipeline/story.ts";
import { createStudio } from "../src/worker/pipeline/studio.ts";
import { translateStory } from "../src/worker/pipeline/translate.ts";
import { checkPlan, dividedBy, evenDays, questionProblem } from "../src/worker/plans.ts";
import { mockProviders } from "../src/worker/providers/mock.ts";
import { PLANNER_AGENT, planner } from "../src/worker/providers/planner.ts";
import type { PlanRequest } from "../src/worker/providers/types.ts";
import { SOURCES, chaptersOf } from "../src/worker/sources.ts";
import { MemoryFileStore } from "../src/worker/storage.ts";
import { storyContext } from "../src/worker/stories.ts";
import { runSeed, visitor } from "./setup.ts";

const files = new MemoryFileStore();
async function make(language: string) {
  const id = `godaan-${language}`, providers = mockProviders();
  await env.DB.prepare("INSERT INTO stories (id, book_id, language) VALUES (?, 'godaan', ?) ON CONFLICT DO NOTHING").bind(id, language).run();
  const run: RunUnit = (stage, work) => unit(env.DB, id, stage, work);
  await (language === "hi-IN" ? makeStory : translateStory)(await storyContext(env, id), { db: env.DB, files, source: providers.source, run, studio: createStudio({ db: env.DB, files, providers, mode: "mock", storyId: id }) });
}
const call = async (path: string, { method = "GET", cookie, bindings = {} }: { method?: string; cookie?: string; bindings?: object } = {}) => {
  const r = await app.request(`/api${path}`, { method, headers: { "content-type": "application/json", ...(cookie && { cookie }) }, ...(method === "GET" ? {} : { body: "{}" }) }, { ...env, ...bindings });
  return { status: r.status, json: (await r.json()) as any };
};
const PLANS = "/stories/godaan/hi-IN/plans", LIVE = { PROVIDER_MODE: "live", SARVAM_API_KEY: "test", AI: {}, SARVAM_PLANNER_ID: "ag_1", TURNSTILE_SECRET: "test" };
const post = async (path: string, bindings = {}) => call(path, { method: "POST", cookie: (await visitor()).cookie, bindings });
const row = (days: number) => env.DB.prepare("SELECT status, attempts, job FROM reading_plans WHERE days = ?").bind(days).first();

beforeEach(async () => {
  await env.DB.batch(["reading_plans", "users", "flashcards", "jobs", "scenes", "passages", "usage", "provider_cache", "stories"].map(t => env.DB.prepare(`DELETE FROM ${t}`)));
  await runSeed();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); PRICES.agentRun = null; });

describe("dividing the chapters", () => {
  it("covers every chapter once, in order, with something to read every day", () => {
    for (const sizes of [Array(36).fill(10), [1, 1, 1, 1, 100], [100, 1, 1, 1, 1], [5, 5, 5], Array.from({ length: 77 }, (_, i) => 500 + ((i * 7919) % 20_000))])
      for (const days of LIMITS.planDays.filter(d => d <= sizes.length)) {
        const ends = evenDays(sizes, days);
        expect([ends.length, ends.at(-1)]).toEqual([days, sizes.length]);
        ends.forEach((to, i) => expect(to).toBeGreaterThan(ends[i - 1] ?? 0));
      }
  });
  it("makes the days about equal", () => expect(evenDays(Array(36).fill(10), 3)).toEqual([12, 24, 36]));
  it.each([
    ["keeps the agent's own days", [4, 6, 10], [4, 6, 10]],
    ["a missing day", [5, 10], null], ["a missing last chapter", [3, 6, 9], null], ["a repeated chapter", [3, 3, 10], null], ["days out of order", [6, 3, 10], null],
    ["a chapter that doesn't exist", [3, 6, 11], null], ["half a chapter", [2.5, 6, 10], null], ["one day with nearly everything", [1, 2, 10], null], ["nonsense", ["x", null, {}], null],
  ])("%s", (_, given, expected) => {
    const sizes = Array(10).fill(10), answer = given.map(lastChapter => ({ lastChapter }));
    expect(dividedBy(answer, sizes, 3)).toEqual(expected ?? evenDays(sizes, 3));
  });
});

describe("questions", () => {
  it.each([
    ["होरी पगहिया क्यों लौटा देता है?", "hi-IN", null], ["Why does Hori give it back?", "en-IN", null],
    ["", "hi-IN", "empty"], ["क".repeat(230) + "?", "hi-IN", "too long"], ["होरी चला गया।", "hi-IN", "not a question"], ["Why does Hori leave?", "hi-IN", "wrong language"],
    ["Have you seen example.com?", "en-IN", "website"], ["Why do critics admire Hori?", "en-IN", "credits"], ["What does 3.1 show?", "en-IN", "by its id"],
    ["घटना 9.1 में होरी ने ऐसा क्यों किया?", "hi-IN", "by its id"], ["क्या पाठक होरी की मदद करता?", "hi-IN", "not to them"], // like the first real plan
    ["तुमने होरी की जगह हीरा पर शक क्यों नहीं किया?", "hi-IN", "what they did"], // from the second
  ])("%s", (question, language, why) => why ? expect(questionProblem(question, language)).toContain(why) : expect(questionProblem(question, language)).toBeNull());

  const events = [1, 2, 3, 4].map(chapter => ({ id: `${chapter}.1`, chapter, text: "x" })), facts = { sizes: [10, 10, 10, 10], days: 2, events, language: "en-IN" };
  const none = async () => new Set<string>(), day = (lastChapter: number, eventId: string, question: string) => ({ lastChapter, eventId, question });
  it("go to the day on which their event is read", async () =>
    expect(await checkPlan({ days: [day(2, "3.1", "Why wait?"), day(4, "1.1", "Why go?")] }, facts, none)).toEqual([{ to: 2, question: "Why go?" }, { to: 4, question: "Why wait?" }]));
  it("are dropped when they are about an unknown event or quote words that aren't in the book", async () => {
    expect(await checkPlan({ days: [day(2, "1.1", "Why go?"), day(4, "9.9", "Why wait?")] }, facts, none)).toEqual([{ to: 2, question: "Why go?" }, { to: 4, question: null }]);
    const quoting = { days: [day(2, "1.1", "Why go?"), day(4, "3.1", "Why say “I will be king”?")] };
    expect((await checkPlan(quoting, facts, none))[1]!.question).toBeNull();
    expect((await checkPlan(quoting, facts, async q => new Set(q)))[1]!.question).toContain("king");
  });
  it("must mostly pass, or the whole answer is refused", async () => {
    await expect(checkPlan({ days: [day(2, "1.1", "No."), day(4, "3.1", "No.")] }, facts, none)).rejects.toThrow(/0 of 2/);
    for (const answer of [null, {}, { days: "x" }]) await expect(checkPlan(answer, facts, none)).rejects.toThrow(/no days/);
  });
});

describe("chapter links", () => {
  it("come from the stored source only", () => {
    const godaan = chaptersOf(SOURCES.godaan!, "x");
    expect([godaan.length, godaan[0]!.label]).toEqual([36, "गोदान-१"]);
    expect(decodeURIComponent(godaan[35]!.url)).toBe("https://hi.wikisource.org/wiki/प्रेमचंद_रचनावली_६/गोदान-३६");
    expect(chaptersOf(SOURCES["pride-and-prejudice"]!, "https://www.gutenberg.org/ebooks/1342")[60]).toEqual({ label: "Chapter 61", url: "https://www.gutenberg.org/ebooks/1342" });
    expect(() => chaptersOf({ kind: "wikisource", host: "evil.test", pages: ["a/b"] }, "x")).toThrow(/not Wikisource/);
  });
});

describe("a reading plan", () => {
  beforeEach(async () => { await make("hi-IN"); });

  it("is made once, checked, and then free to read for everyone", async () => {
    expect((await call(PLANS)).json).toEqual({ chapters: 36, options: LIMITS.planDays.map(days => ({ days, state: "can-make" })) });
    expect((await call(`${PLANS}/7`)).status).toBe(404);
    expect(await post(`${PLANS}/7`)).toEqual({ status: 202, json: { state: "making" } });
    const { json } = await call(`${PLANS}/7`); // no cookie
    expect(json.state).toBe("ready");
    const days = json.plan.days as { chapters: { label: string; url: string }[]; minutes: number; question: string | null }[];
    expect(days).toHaveLength(7);
    expect(days.flatMap(d => d.chapters.map(c => c.label))).toEqual(chaptersOf(SOURCES.godaan!, "").map(c => c.label));
    expect(days[0]!.question).toMatch(/\?$/);
    expect(days.slice(1).every(d => d.question === null)).toBe(true); // the sample has the text of chapter 1 only
    expect(days.every(d => d.minutes >= 5)).toBe(true);
    expect((await call(PLANS)).json.options[1]).toEqual({ days: 7, state: "ready" });
    expect((await post(`${PLANS}/7`)).json).toEqual({ state: "ready" });
    expect(await env.DB.prepare("SELECT count(*) AS n FROM usage WHERE operation = 'plan'").first("n")).toBe(1);
  });
  it("asks its questions in the story's language", async () => {
    for (const language of ["en-IN", "bn-IN"]) {
      await make(language);
      await post(`/stories/godaan/${language}/plans/3`);
      const { question } = (await call(`/stories/godaan/${language}/plans/3`)).json.plan.days[0];
      expect(questionProblem(question, language)).toBeNull();
    }
  });
  it("needs a bot check, a story that can be played, and a number of days on offer", async () => {
    expect((await call(`${PLANS}/7`, { method: "POST" })).json.error.code).toBe("check_needed");
    for (const path of [`${PLANS}/8`, "/stories/godaan/ta-IN/plans/7", "/stories/nope/hi-IN/plans/7"]) expect((await post(path)).status, path).toBe(404);
    for (const path of ["/stories/godaan/ta-IN/plans", "/stories/nope/hi-IN/plans"]) expect((await call(path)).status, path).toBe(404);
    expect(await env.DB.prepare("SELECT count(*) AS n FROM reading_plans").first("n")).toBe(0);
  });
  it("offers nothing for a book we may not use", async () => {
    await env.DB.prepare("UPDATE authors SET death_year = 2020 WHERE id = (SELECT author_id FROM books WHERE id = 'godaan')").run();
    expect([(await call(PLANS)).status, (await post(`${PLANS}/7`)).status]).toEqual([404, 404]);
  });
  it("offers no more days than the book has chapters", async () => {
    await env.DB.prepare("INSERT INTO stories (id, book_id, language, status) VALUES ('devdas-bn-IN', 'devdas', 'bn-IN', 'ready')").run();
    expect((await call("/stories/devdas/bn-IN/plans")).json.options.map((o: { days: number }) => o.days)).toEqual([3, 7, 14]);
  });
  it("stops at the daily limit, without a trace", async () => {
    await env.DB.prepare(`INSERT INTO reading_plans (story_id, days, status) SELECT 'godaan-hi-IN', 100 + value, 'failed' FROM json_each(?)`).bind(JSON.stringify(Array.from({ length: LIMITS.plansPerDay }, (_, i) => i))).run();
    expect((await post(`${PLANS}/7`)).status).toBe(429);
    expect(await row(7)).toBeNull();
  });
  it("gives up on an agent that never answers, and allows only so many tries", async () => {
    const insert = (job: string | null, age: number) => env.DB.prepare("INSERT OR REPLACE INTO reading_plans (story_id, days, status, job, started_at) VALUES ('godaan-hi-IN', 7, 'making', ?, strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?))").bind(job, `-${age} seconds`).run();
    await insert(null, 5);
    expect((await call(`${PLANS}/7`)).json).toEqual({ state: "making" });
    await insert(null, 90);
    expect((await call(`${PLANS}/7`)).json).toEqual({ state: "failed", canStart: true });
    await env.DB.prepare("UPDATE reading_plans SET attempts = ?").bind(LIMITS.planTries).run();
    expect((await call(`${PLANS}/7`)).json).toEqual({ state: "failed", canStart: false });
    expect((await call(PLANS)).json.options[1].state).toBe("unavailable");
    expect((await post(`${PLANS}/7`)).status).toBe(503);
  });
});

describe("plans on the live site", () => {
  beforeEach(async () => { await make("hi-IN"); });
  /** Answers like Sarvam's agent API. */
  const sarvamSays = (turn: () => Response) => {
    const f = vi.fn(async (url: string, _init?: RequestInit) => url.endsWith("/v1/conversations") ? Response.json({ id: "s1" }) : url.endsWith("/v1/responses") ? Response.json({ responseId: "r1" }, { status: 202 }) : turn());
    vi.stubGlobal("fetch", f);
    return f;
  };

  it("call nobody while the price is unknown, or without an agent or a bot check", async () => {
    const f = sarvamSays(() => Response.json({}));
    expect((await post(`${PLANS}/7`, LIVE)).status).toBe(503);
    PRICES.agentRun = 2;
    expect((await post(`${PLANS}/7`, { ...LIVE, SARVAM_PLANNER_ID: undefined })).status).toBe(503);
    expect((await call(PLANS, { bindings: { ...LIVE, TURNSTILE_SECRET: undefined } })).json.options.every((o: { state: string }) => o.state === "unavailable")).toBe(true);
    expect(f).not.toHaveBeenCalled();
    expect(await row(7)).toBeNull();
  });
  it("still show plans that were made before", async () => {
    await post(`${PLANS}/7`); await call(`${PLANS}/7`);
    expect((await call(PLANS, { bindings: LIVE })).json.options.map((o: { state: string }) => o.state)).toEqual(["unavailable", "ready", "unavailable", "unavailable", "unavailable"]);
    expect((await call(`${PLANS}/7`, { bindings: LIVE })).json.state).toBe("ready");
  });
  it("wait for the agent, check its answer and pay once", async () => {
    PRICES.agentRun = 2;
    let done = false;
    const f = sarvamSays(() => Response.json(done ? { status: "completed", structuredOutput: { days: [12, 24, 36].map(lastChapter => ({ lastChapter, eventId: "1.1", question: "होरी जल्दी क्यों जाना चाहता है?" })) } } : { status: "in_progress" }));
    expect((await post(`${PLANS}/3`, LIVE)).status).toBe(202);
    expect((await call(`${PLANS}/3`, { bindings: LIVE })).json).toEqual({ state: "making" });
    await post(`${PLANS}/3`, LIVE);
    done = true;
    const { json } = await call(`${PLANS}/3`, { bindings: LIVE });
    expect(json.plan.days.map((d: { question: string | null }) => d.question)).toEqual(["होरी जल्दी क्यों जाना चाहता है?", null, null]);
    expect(f.mock.calls.filter(([url]) => url.endsWith("/v1/responses"))).toHaveLength(1);
    expect(await env.DB.prepare("SELECT sum(amount) AS n FROM usage WHERE provider = 'live'").first("n")).toBe(2);
  });
  it("can be tried again after a bad answer, and then ask afresh", async () => {
    PRICES.agentRun = 2;
    const f = sarvamSays(() => Response.json({ status: "failed", error: { code: "schema_mismatch" } }));
    await post(`${PLANS}/3`, LIVE);
    expect((await call(`${PLANS}/3`, { bindings: LIVE })).json).toEqual({ state: "failed", canStart: true });
    expect((await post(`${PLANS}/3`, LIVE)).status).toBe(202);
    expect(f.mock.calls.filter(([url]) => url.endsWith("/v1/responses"))).toHaveLength(2);
    expect(await row(3)).toEqual({ status: "making", attempts: 2, job: "s1/r1" });
  });
  it("don't lose a paid answer to a passing fault", async () => {
    PRICES.agentRun = 2;
    sarvamSays(() => Response.json({}, { status: 500 }));
    await post(`${PLANS}/3`, LIVE);
    expect((await call(`${PLANS}/3`, { bindings: LIVE })).json).toEqual({ state: "making" });
    await env.DB.prepare("UPDATE reading_plans SET started_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-10 minutes')").run();
    expect((await call(`${PLANS}/3`, { bindings: LIVE })).json.state).toBe("failed");
  });
  it("don't count or charge a try that was turned away", async () => {
    PRICES.agentRun = 2;
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: { code: "CHAT_RATE_LIMIT" } }, { status: 429 })));
    expect((await post(`${PLANS}/3`, LIVE)).status).toBe(503);
    expect(await row(3)).toEqual({ status: "failed", attempts: 0, job: null });
    expect(await env.DB.prepare("SELECT sum(amount) AS n FROM usage WHERE provider = 'live'").first("n")).toBe(0);
  });
});

describe("Sarvam's Managed Agents", () => {
  const request: PlanRequest = { title: "Godaan", author: "Premchand", language: "hi-IN", days: 3, chapters: [{ chapter: 1, length: 9, events: [{ id: "1.1", text: "Hori leaves" }] }] };
  it("gets the documented calls", async () => {
    const f = vi.fn(async (url: string, _init: RequestInit) => Response.json(url.endsWith("conversations") ? { id: "s 1" } : url.endsWith("/status") ? { status: "completed" } : { responseId: "r1", structuredOutput: { days: [] } }));
    const p = planner("key", "ag_1", f), job = await p.start(request);
    expect(await p.result(job)).toEqual({ days: [] });
    const base = "https://chat.sarvamclaw.sarvam.ai/v1";
    expect(f.mock.calls.map(([url, i]) => `${i.method} ${url}`)).toEqual([`POST ${base}/conversations`, `POST ${base}/responses`, `GET ${base}/conversations/s%201/responses/r1/status`, `GET ${base}/conversations/s%201/responses/r1`]);
    expect(f.mock.calls[0]![1].headers).toMatchObject({ authorization: "Bearer key", "x-panja-origin": "managed_agents" });
    const body = JSON.parse(f.mock.calls[1]![1].body as string);
    expect(body).toMatchObject({ id: "s 1", agentId: "ag_1", stream: false, message: { role: "user", parts: [{ type: "text" }] } });
    expect(body.message.parts[0].text).toMatch(/^Plan 3 days\. Write the questions in Hindi/);
  });
  it.each([[402, "", /credits/], [400, "CHAT_BALANCE_EXHAUSTED", /credits/], [409, "CHAT_CONFLICT", /409/], [500, "CHAT_INTERNAL", /500/]])("explains a %i %s", async (status, code, message) =>
    expect(planner("key", "ag_1", async () => Response.json({ error: { code, message: "why" } }, { status })).start(request)).rejects.toThrow(message));
  it("has no tools, and a schema with only the keywords the docs allow", () => {
    expect(Object.values(PLANNER_AGENT.settings.builtin_tools).every(v => v === false)).toBe(true);
    expect(JSON.stringify(PLANNER_AGENT.settings.output_schema)).not.toMatch(/"(pattern|\$ref|uniqueItems)"/);
  });
});
