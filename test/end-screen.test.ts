import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTHORS, BOOKS } from "../catalog/books.ts";
import { seedStatements } from "../catalog/seed.ts";
import type { Book, Manifest } from "../src/shared/api.ts";
import { bookLinks } from "../src/shared/links.ts";
import html from "../src/worker/fixtures/godaan-1.html?raw";
import * as sample from "../src/worker/fixtures/godaan.ts";
import app from "../src/worker/index.ts";
import { checkCard } from "../src/worker/pipeline/cards.ts";
import { type RunUnit, unit } from "../src/worker/pipeline/jobs.ts";
import { makeStory } from "../src/worker/pipeline/story.ts";
import { createStudio } from "../src/worker/pipeline/studio.ts";
import { appearsIn } from "../src/worker/pipeline/text.ts";
import { translateStory } from "../src/worker/pipeline/translate.ts";
import { mockProviders } from "../src/worker/providers/mock.ts";
import type { LlmRequest, Providers } from "../src/worker/providers/types.ts";
import { cleanWikisource } from "../src/worker/sources.ts";
import { storyContext } from "../src/worker/stories.ts";
import { MemoryFileStore } from "../src/worker/storage.ts";
import { runSeed, visitor } from "./setup.ts";

const text = cleanWikisource(html).text;
const events = sample.events.map((e, i) => ({ id: `e${i + 1}`, ...e }));
const files = new MemoryFileStore();

async function make(language: string, change: (p: Providers) => void = () => {}): Promise<Manifest> {
  const id = `godaan-${language}`, providers = mockProviders();
  change(providers);
  await env.DB.prepare("INSERT INTO stories (id, book_id, language) VALUES (?, 'godaan', ?) ON CONFLICT DO NOTHING").bind(id, language).run();
  const story = await storyContext(env, id), run: RunUnit = (stage, work) => unit(env.DB, id, stage, work);
  return (await (language === "hi-IN" ? makeStory : translateStory)(story, {
    db: env.DB, files, source: providers.source, run, studio: createStudio({ db: env.DB, files, providers, mode: "mock", storyId: id }),
  }))!;
}
/** Changes what the model answers for one task. */
const answering = (task: LlmRequest["task"], answer: (call: number) => unknown) => (p: Providers) => {
  const real = p.llm.complete; let n = 0;
  p.llm.complete = async r => (r.task === task ? { text: JSON.stringify(answer(++n)), inputTokens: 1, outputTokens: 1 } : real(r));
};
beforeEach(async () => {
  await env.DB.batch(["link_clicks", "feedback", "users", "flashcards", "jobs", "scenes", "usage", "provider_cache", "stories"].map(t => env.DB.prepare(`DELETE FROM ${t}`)));
  await runSeed();
});

describe("flashcard checks", () => {
  const card = sample.cards[0]!, why = (change: object) => checkCard({ ...card, ...change }, events, q => appearsIn(text, q)).join();
  it("passes every sample card", () => { for (const c of sample.cards) expect(checkCard(c, events, q => appearsIn(text, q)), c.question).toEqual([]); });
  it.each([
    ["a made-up quote", { quote: "होरी ने कहा कि वह राजा बनेगा" }, "not in the book"],
    ["invented words in quotation marks", { answer: "वह कहता है, “मैं राजा बनूँगा आज”" }, "words that are not in the book"],
    ["an unknown event", { eventIds: ["e999"] }, "no known event"],
    ["no citation", { eventIds: [] }, "no known event"],
    ["an empty side", { reasoning: " " }, "empty"],
    ["a card that is too long", { reasoning: "क".repeat(500) }, "longer than"],
    ["a named critic without a source", { attributedTo: "Someone" }, "without a stored source"],
    ["a vague critic", { reasoning: "Many critics see it this way" }, "without a stored source"],
    ["a vague critic in Hindi", { reasoning: "आलोचक ऐसा मानते हैं" }, "without a stored source"],
  ])("rejects %s", (_, change, reason) => expect(why(change)).toContain(reason));
  it("cannot store a critic without a source either", async () => {
    await make("hi-IN");
    await expect(env.DB.prepare("UPDATE flashcards SET attributed_to = 'Someone'").run()).rejects.toThrow(/CHECK/);
  });
});

describe("flashcards in a story", () => {
  const bad = { cards: sample.cards.map(c => ({ ...c, quote: "यह पुस्तक में कहीं नहीं है" })) };
  it("come with every language, keeping the book's own line", async () => {
    const hi = await make("hi-IN");
    expect(hi.cards).toHaveLength(5);
    for (const language of ["en-IN", "bn-IN"]) {
      const m = await make(language);
      expect(m.original).toBe("hi-IN");
      expect(m.cards.map(c => c.quote)).toEqual(hi.cards.map(c => c.quote));
      for (const [i, c] of m.cards.entries()) { expect(c.question).not.toBe(hi.cards[i]!.question); expect(c.quoteTranslated).toBeTruthy(); }
    }
  });
  it("drop only the bad card when enough are good", async () => {
    const m = await make("hi-IN", answering("cards", () => ({ cards: sample.cards.map((c, i) => (i === 1 ? bad.cards[1] : c)) })));
    expect(m.cards.map(c => c.question)).toEqual(sample.cards.filter((_, i) => i !== 1).map(c => c.question));
  });
  it("drop what the fact-check rejects", async () =>
    expect((await make("hi-IN", answering("cardcheck", () => ({ problems: [{ card: 5, problem: "unsupported" }] })))).cards).toHaveLength(4));
  it("are asked for once more when most are bad", async () =>
    expect((await make("hi-IN", answering("cards", n => (n === 1 ? bad : { cards: sample.cards })))).cards).toHaveLength(5));
  it.each([
    ["every card is bad", answering("cards", () => bad)],
    ["the model fails", (p: Providers) => { const real = p.llm.complete; p.llm.complete = async r => { if (r.task === "cards") throw new Error("down"); return real(r); }; }],
  ])("never stop the story when %s", async (_, change) => {
    const m = await make("hi-IN", change);
    expect([m.cards.length, m.parts.story.length]).toEqual([0, 8]);
    expect(await env.DB.prepare("SELECT status FROM stories").first("status")).toBe("ready");
    expect((await make("bn-IN")).parts.story).toHaveLength(8);
  });
  it("skip one that cannot be translated", async () => {
    await make("hi-IN");
    const m = await make("bn-IN", p => { const real = p.translator.translate; p.translator.translate = async r => (r.text === sample.cards[2]!.question ? "Sorry" : real(r)); });
    expect([m.cards.length, m.parts.story.length]).toEqual([4, 8]);
  });
});

const call = async (path: string, { method = "GET", body, cookie, headers = {}, bindings = {} }: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string>; bindings?: object } = {}) => {
  const r = await app.request(`/api${path}`, {
    method, headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(cookie ? { cookie } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  }, { ...env, ...bindings });
  return { status: r.status, cookie: r.headers.get("set-cookie"), json: r.status === 204 ? null : (await r.json()) as any };
};
const FEEDBACK = "/stories/godaan/hi-IN/feedback";

describe("feedback", () => {
  const send = async (body: unknown, cookie?: string) => call(FEEDBACK, { method: "PUT", body, cookie: cookie ?? (await visitor()).cookie });
  const total = () => env.DB.prepare("SELECT count(*) AS n FROM feedback").first("n");
  beforeEach(async () => { await make("hi-IN"); });

  it("keeps one entry per person per story, and lets them edit it", async () => {
    expect((await call(FEEDBACK)).json).toEqual({ feedback: null });
    const me = (await visitor()).cookie;
    await send({ stars: 3, wantsToRead: "maybe", comment: "  ठीक है  " }, me);
    expect((await call(FEEDBACK, { cookie: me })).json.feedback).toEqual({ stars: 3, wantsToRead: "maybe", comment: "ठीक है" });
    await send({ stars: 5, wantsToRead: "yes" }, me);
    expect((await call(FEEDBACK, { cookie: me })).json.feedback).toEqual({ stars: 5, wantsToRead: "yes", comment: null });
    expect(await total()).toBe(1);
    await send({ stars: 1 }); // someone else
    expect(await total()).toBe(2);
    expect((await call(FEEDBACK, { cookie: "reader=' OR 1=1" })).json).toEqual({ feedback: null });
  });
  it("does not set a cookie just for looking", async () => {
    for (const path of [FEEDBACK, "/books/godaan", "/stories/godaan/hi-IN"]) expect((await call(path)).cookie).toBeNull();
  });
  it.each([
    ["nothing", {}], ["blank text only", { comment: "  " }], ["zero stars", { stars: 0 }], ["six stars", { stars: 6 }], ["half stars", { stars: 2.5 }], ["stars as text", { stars: "5" }],
    ["an unknown answer", { wantsToRead: "perhaps" }], ["a long comment", { comment: "x".repeat(501) }], ["a list", []], ["broken JSON", "{"],
  ])("refuses %s", async (_, body) => { expect((await send(body)).status).toBe(400); expect(await total()).toBe(0); });
  it("refuses huge bodies, other formats, and stories that don't exist", async () => {
    expect((await send({ stars: 5, comment: "x".repeat(5_000) })).status).toBe(413);
    expect((await call(FEEDBACK, { method: "PUT", cookie: (await visitor()).cookie, body: '{"stars":5}', headers: { "content-type": "text/plain" } })).status).toBe(400);
    for (const path of ["/stories/godaan/ta-IN/feedback", "/stories/nope/hi-IN/feedback"]) expect((await call(path, { method: "PUT", body: { stars: 5 }, cookie: (await visitor()).cookie })).status).toBe(404);
    expect(await total()).toBe(0);
  });
});

describe("book links", () => {
  const book = async (id: string) => (await call(`/books/${id}`)).json.book as Book;
  it("search with the encoded title, author and language", async () => {
    const godaan = await book("godaan");
    expect(bookLinks(godaan, "hi-IN")).toEqual({
      amazon: `https://www.amazon.in/s?k=${encodeURIComponent("गोदान प्रेमचंद Hindi")}`,
      flipkart: `https://www.flipkart.com/search?q=${encodeURIComponent("गोदान प्रेमचंद Hindi")}`,
      free: godaan.source.url,
    });
    expect(new URL(bookLinks(godaan, "bn-IN").amazon).searchParams.get("k")).toBe("Godaan Premchand Bengali");
    expect(new URL(bookLinks(await book("gora"), "bn-IN").flipkart).searchParams.get("q")).toBe("গোরা রবীন্দ্রনাথ ঠাকুর Bengali");
    expect(new URL(bookLinks({ ...godaan, title: "A & B = 100%?#" }, "en-IN").amazon).searchParams.get("k")).toBe("A & B = 100%?# Premchand English");
  });
  it("prefer a stored link, for its own language only, and never one to another site", async () => {
    const url = "https://www.amazon.in/dp/TEST";
    await env.DB.prepare("UPDATE books SET buy_links = ? WHERE id = 'godaan'").bind(JSON.stringify({ "hi-IN": { amazon: url, flipkart: "https://evil.test/x" } })).run();
    const godaan = await book("godaan");
    expect(bookLinks(godaan, "hi-IN").amazon).toBe(url);
    expect(bookLinks(godaan, "hi-IN").flipkart).toContain("https://www.flipkart.com/search?q=");
    expect(bookLinks(godaan, "en-IN").amazon).toContain("/s?k=");
    const wrong = { ...BOOKS[0]!, buyLinks: { "hi-IN": { amazon: "https://www.amazon.in.evil.test/dp/1" } } };
    expect(() => seedStatements([wrong], AUTHORS)).toThrow(/is not an allowed amazon link/);
  });
});

describe("clicks and the admin report", () => {
  const click = async (body: unknown, book = "godaan", cookie?: string) => call(`/books/${book}/clicks`, { method: "POST", body, cookie: cookie ?? (await visitor()).cookie });
  it("shows feedback and clicks by book and language", async () => {
    await make("hi-IN"); await make("bn-IN");
    for (const body of [{ stars: 5, wantsToRead: "yes", comment: "<b>अच्छा</b>" }, { stars: 2, wantsToRead: "no" }, { wantsToRead: "maybe" }]) await call(FEEDBACK, { method: "PUT", body, cookie: (await visitor()).cookie });
    for (const target of ["amazon", "amazon", "free"]) expect((await click({ target, language: "hi-IN" })).status).toBe(204);
    await click({ target: "flipkart", language: "en-IN" }); // clicks but no feedback
    vi.stubEnv("DEV", true);
    const { rows, comments } = (await call("/admin/report")).json;
    vi.unstubAllEnvs();
    expect(rows).toEqual([
      { book: "Godaan", language: "en-IN", answers: 0, rated: 0, stars: null, yes: 0, maybe: 0, no: 0, amazon: 0, flipkart: 1, free: 0 },
      { book: "Godaan", language: "hi-IN", answers: 3, rated: 2, stars: 3.5, yes: 1, maybe: 1, no: 1, amazon: 2, flipkart: 0, free: 1 },
    ]);
    expect(comments).toEqual([expect.objectContaining({ book: "Godaan", language: "hi-IN", stars: 5, comment: "<b>अच्छा</b>" })]);
  });
  it("stops counting one person's clicks at the daily limit", async () => {
    const me = await visitor();
    await env.DB.batch(Array.from({ length: 49 }, () => env.DB.prepare("INSERT INTO link_clicks (book_id, user_id, language, target) VALUES ('godaan', ?, 'hi-IN', 'free')").bind(me.id)));
    for (let i = 0; i < 3; i++) await click({ target: "free", language: "hi-IN" }, "godaan", me.cookie);
    expect(await env.DB.prepare("SELECT count(*) AS n FROM link_clicks").first("n")).toBe(50);
  });
  it("refuses unknown shops, languages and books", async () => {
    for (const body of [{ target: "ebay", language: "hi-IN" }, { target: "amazon", language: "xx" }, { target: "amazon" }, {}, null]) expect((await click(body)).status).toBe(400);
    expect((await click({ target: "amazon", language: "hi-IN" }, "nope")).status).toBe(404);
    expect(await env.DB.prepare("SELECT count(*) AS n FROM link_clicks").first("n")).toBe(0);
  });
});
