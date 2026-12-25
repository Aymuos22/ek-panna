import { introspectWorkflow } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIMITS } from "../src/worker/config.ts";
import { NIRMALA } from "../src/worker/fixtures/samples.ts";
import app from "../src/worker/index.ts";
import { type Get, checkBook, searchBooks, wikiGet } from "../src/worker/lookup.ts";
import { listNotifications, notifyRequesters, parseSubscription, pushWaiting, saveSubscription } from "../src/worker/notify.ts";
import { Fatal, Paused } from "../src/worker/pipeline/errors.ts";
import { createStudio } from "../src/worker/pipeline/studio.ts";
import { mockProviders } from "../src/worker/providers/mock.ts";
import { type Outcome, findCandidates, listRequests, requestBook, requestStory } from "../src/worker/requests.ts";
import { startStory } from "../src/worker/stories.ts";
import { MemoryFileStore } from "../src/worker/storage.ts";
import { textSource } from "../src/worker/text-source.ts";
import { authorization, encrypt, fromBase64Url, push, toBase64Url } from "../src/worker/webpush.ts";
import wikidata from "./fixtures/wikidata.json";
import { runSeed, visitor } from "./setup.ts";

const BOOK = "Q17012527", AUTHOR = "Q174152";
type Change = { claims?: (book: any, author: any) => void; chapters?: string[]; root?: string; last?: string };
const deva = (n: number) => String(n).replace(/\d/g, d => String.fromCodePoint(0x966 + Number(d)));
const CHAPTERS = Array.from({ length: 25 }, (_, i) => `निर्मला/${deva(i + 1)}`);

/** Wikidata's real answers, trimmed, and a Wikisource shaped like the real one. Counts what is asked. */
function wiki({ claims = () => {}, chapters = CHAPTERS, root = '<a title="लेखक:प्रेमचंद">प्रेमचंद</a><a title="निर्मला/१">आगे</a>', last = '<a title="निर्मला/२४">पीछे</a>' }: Change = {}) {
  const all = structuredClone(wikidata) as any;
  claims(all[BOOK].claims, all[AUTHOR].claims);
  const get = vi.fn<Get>(async url => {
    const p = new URL(url).searchParams;
    if (p.get("action") === "wbsearchentities") return { search: [{ id: BOOK }, { id: AUTHOR }] };
    if (p.get("action") === "wbgetentities") return { entities: Object.fromEntries(p.get("ids")!.split("|").map(id => [id, all[id] ?? { id, missing: "" }])) };
    if (p.get("action") === "query") return { query: { pages: root ? { 1: { title: "निर्मला" } } : { "-1": { missing: "" } }, allpages: chapters.map(title => ({ title })) } };
    return { parse: { text: { "*": p.get("page") === "निर्मला" ? root : last } } };
  });
  return get;
}
const died = (year: number, precision = 9) => (_: any, author: any) => { author.P570 = [{ rank: "normal", mainsnak: { snaktype: "value", datavalue: { value: { time: `+${year}-01-01T00:00:00Z`, precision } } } }]; };

/** Starts nothing, but remembers what would have started. */
const quiet = () => { const started: string[] = []; return { started, env: { ...env, STORY: { get: async () => ({ status: async () => ({ status: "running" }), terminate: async () => {} }), create: async ({ params }: any) => { started.push(params.storyId); } } } as unknown as Env }; };
const finish = async (status: "ready" | "failed", id = `${NIRMALA}-hi-IN`) => { await env.DB.prepare("UPDATE stories SET status = ? WHERE id = ?").bind(status, id).run(); await notifyRequesters(env, id); };
const refusal = (o: Outcome) => ("refused" in o ? o.refused : o.state);

beforeEach(async () => {
  await env.DB.batch(["push_subscriptions", "notifications", "requests", "lookups", "link_clicks", "feedback", "users", "flashcards", "jobs", "scenes", "usage", "provider_cache", "stories", "books", "authors"].map(t => env.DB.prepare(`DELETE FROM ${t}`)));
  await runSeed();
});
afterEach(() => vi.unstubAllGlobals());

describe("looking a book up", () => {
  it("finds books, and leaves out people and films", async () =>
    expect(await searchBooks(wiki(), "निर्मला", "premchand")).toEqual([{ id: BOOK, title: "Nirmala", titleNative: "निर्मला", author: "Premchand", year: 1926 }]));
  it("clears Nirmala, with all 25 chapters in number order", async () => {
    const v = await checkBook(wiki({ chapters: [...CHAPTERS].sort() }), BOOK);
    expect(v).toMatchObject({ ok: true, facts: { language: "hi-IN", publishedYear: 1926, rights: { freeSince: 1997 }, author: { deathYear: 1936, gender: "male", nameNative: "प्रेमचंद" }, source: { host: "hi.wikisource.org", pages: CHAPTERS } } });
  });
  it.each<[string, Change, string]>([
    ["an author who died too recently", { claims: died(2001) }, "until the end of 2061"],
    ["an author with no recorded death", { claims: (_, a) => { delete a.P570; } }, "probably still in copyright"],
    ["an unknown death year", { claims: (_, a) => { a.P570[0].mainsnak = { snaktype: "somevalue" }; } }, "don't know when the author died"],
    ["a death known only to the century", { claims: died(1900, 7) }, "don't know when the author died"],
    ["sources that disagree, taking the later year", { claims: (b, a) => { const old = a.P570[0]; died(1990)(b, a); a.P570.push(old); } }, "died in 1990"],
    ["publication after the author's death", { claims: b => { b.P577[0].mainsnak.datavalue.value.time = "+1950-00-00T00:00:00Z"; } }, "after the author's death"],
    ["no publication year", { claims: b => { delete b.P577; } }, "first published"],
    ["two authors", { claims: b => { b.P50.push(structuredClone(b.P50[0])); } }, "one known author"],
    ["another original language", { claims: b => { b.P407[0].mainsnak.datavalue.value.id = "Q150"; } }, "first written in English or one of our Indian languages"],
    ["no original language", { claims: b => { delete b.P407; } }, "which language"],
    ["a film", { claims: b => { b.P31[0].mainsnak.datavalue.value.id = "Q11424"; } }, "couldn't find that book"],
    ["no Wikisource page", { root: "" }, "couldn't find this book's full text"],
    ["a page that names another author", { root: '<a title="निर्मला/१">आगे</a>' }, "couldn't confirm that it's by this author"],
    ["a gap in the chapters", { chapters: CHAPTERS.filter((_, i) => i !== 7) }, "chapters seem to be missing"],
    ["a last chapter that leads to a missing one", { last: '<a class="new" title="निर्मला/२६ (पृष्ठ मौजूद नहीं है)">आगे</a>' }, "chapters seem to be missing"],
  ])("refuses %s", async (_, change, why) => {
    const v = await checkBook(wiki(change), BOOK);
    expect(v.ok ? "allowed" : v.reasons.join(" ")).toContain(why);
  });
  it("waits as long as a busy Wikidata asks, then tries once more", async () => {
    const answers = [new Response("slow down", { status: 429, headers: { "retry-after": "0.01" } }), Response.json({ search: [] }), Response.json({ entities: {} })];
    const f = vi.fn(async () => answers.shift()!); vi.stubGlobal("fetch", f);
    expect(await searchBooks(wikiGet, "x", "")).toEqual([]);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("asks Wikidata the same thing only once a day", async () => {
    const get = wiki();
    await findCandidates(env, "निर्मला", "", get);
    const asked = get.mock.calls.length;
    await findCandidates(env, " निर्मला ", "", get);
    expect(get).toHaveBeenCalledTimes(asked);
  });
});

describe("requesting a book", () => {
  it("adds an allowed book under the author we already have, hidden until its story is ready", async () => {
    const q = quiet(), me = await visitor();
    expect(await requestBook(q.env, me.id, BOOK, "hi-IN", wiki())).toEqual({ state: "making", bookId: NIRMALA, language: "hi-IN" });
    expect(q.started).toEqual([`${NIRMALA}-hi-IN`]);
    expect(await env.DB.prepare("SELECT author_id, text_source_url FROM books WHERE id = ?").bind(NIRMALA).first()).toEqual({ author_id: "premchand", text_source_url: `https://hi.wikisource.org/wiki/${encodeURIComponent("निर्मला")}` });
    const shown = async () => (await (await app.request("/api/books?q=nirmala", {}, env)).json() as any).books.length;
    expect(await shown()).toBe(0);
    await finish("ready");
    expect(await shown()).toBe(1);
    expect((await findCandidates(env, "निर्मला", "", wiki()))[0]!.bookId).toBe(NIRMALA);
  });
  it("lets several people share one story, and tells each of them once", async () => {
    const q = quiet(), people = await Promise.all([visitor(), visitor(), visitor()]);
    await Promise.all(people.map(p => requestBook(q.env, p.id, BOOK, "hi-IN", wiki())));
    await requestBook(q.env, people[0]!.id, BOOK, "hi-IN", wiki()); // asking twice
    expect(q.started).toHaveLength(1);
    await finish("ready"); await notifyRequesters(env, `${NIRMALA}-hi-IN`); // a repeated step
    for (const p of people) {
      const n = await listNotifications(env.DB, p.id);
      expect(n).toMatchObject({ unread: 1, items: [{ message: "Nirmala is ready in Hindi.", ready: true, bookId: NIRMALA, language: "hi-IN", read: false }] });
    }
  });
  it("says when a story failed, and says so again if it later works", async () => {
    const q = quiet(), me = await visitor();
    await requestBook(q.env, me.id, BOOK, "hi-IN", wiki());
    await finish("failed"); await finish("ready");
    expect((await listNotifications(env.DB, me.id)).items.map(i => i.ready)).toEqual([true, true]);
    expect((await listNotifications(env.DB, me.id)).items.map(i => i.message).sort()).toEqual(["Nirmala is ready in Hindi.", "We couldn't finish Nirmala in Hindi."]);
  });
  it("counts news as read once its story is opened", async () => {
    const q = quiet(), me = await visitor();
    await requestBook(q.env, me.id, BOOK, "hi-IN", wiki());
    await finish("ready");
    const read = (body: string) => app.request("/api/notifications/read", { method: "PUT", headers: { cookie: me.cookie, "content-type": "application/json" }, body }, env);
    await read(JSON.stringify({ bookId: "godaan", language: "hi-IN" }));
    expect((await listNotifications(env.DB, me.id)).unread).toBe(1);
    await read(JSON.stringify({ bookId: NIRMALA, language: "hi-IN" }));
    expect((await listNotifications(env.DB, me.id)).unread).toBe(0);
  });
  it("creates nothing for a refused book", async () => {
    const q = quiet(), me = await visitor();
    expect(await requestBook(q.env, me.id, BOOK, "hi-IN", wiki({ claims: died(2001) }))).toMatchObject({ refused: "rights", reasons: [expect.stringContaining("2061")] });
    await env.DB.prepare("DELETE FROM lookups").run();
    expect(await requestBook(q.env, me.id, BOOK, "ta-IN", wiki())).toMatchObject({ refused: "unavailable", reasons: [expect.stringContaining("sample version")] });
    expect([q.started, await env.DB.prepare("SELECT (SELECT count(*) FROM requests) + (SELECT count(*) FROM books WHERE requested = 1) AS n").first("n")]).toEqual([[], 0]);
  });
  it("allows one new book a day per person, even when asked at once", async () => {
    const q = quiet(), me = await visitor();
    await env.DB.prepare("INSERT INTO requests (id, user_id, book_id, title, language, new_book, status) VALUES ('r', ?, 'gora', 'Gora', 'bn-IN', 1, 'ready')").bind(me.id).run();
    expect(refusal(await requestBook(q.env, me.id, BOOK, "hi-IN", wiki()))).toBe("limit");
    await env.DB.prepare("UPDATE requests SET created_at = '2020-01-01T00:00:00Z'").run();
    expect(refusal(await requestBook(q.env, me.id, BOOK, "hi-IN", wiki()))).toBe("making");
    const you = await visitor(); // two new books in the same moment
    const both = await Promise.all(["gora", "devdas"].map(id => requestStory({ ...q.env, PROVIDER_MODE: "live", TURNSTILE_SECRET: "s" } as unknown as Env, you.id, id, "bn-IN", true)));
    expect(both.map(refusal).sort()).toEqual(["limit", "making"]);
  });
  it("allows three unfinished stories per person, even when asked at once", async () => {
    const live = { ...quiet().env, PROVIDER_MODE: "live", TURNSTILE_SECRET: "s" } as unknown as Env, me = await visitor();
    const all = await Promise.all(["hi-IN", "bn-IN", "en-IN", "ta-IN", "te-IN"].map(l => requestStory(live, me.id, "godaan", l)));
    expect(all.map(refusal).sort()).toEqual(["limit", "limit", "making", "making", "making"]);
    await finish("ready", "godaan-hi-IN");
    expect(refusal(await requestStory(live, me.id, "godaan", "kn-IN"))).toBe("making");
  });
  it("closes live mode to new stories when the total budget is nearly used", async () => {
    const live = { ...quiet().env, PROVIDER_MODE: "live", TURNSTILE_SECRET: "s" } as unknown as Env, me = await visitor();
    await env.DB.prepare("INSERT INTO usage (provider, operation, unit, amount, day) VALUES ('live', 'x', 'inr', ?, '2020-01-01')").bind(LIMITS.inrTotal - LIMITS.inrPerStory + 1).run();
    expect(refusal(await requestStory(live, me.id, "godaan", "hi-IN"))).toBe("unavailable");
  });
  it("never spends past the total limit, whatever day it is", async () => {
    await env.DB.prepare("INSERT INTO stories (id, book_id, language) VALUES ('s', 'godaan', 'ta-IN')").run();
    await env.DB.prepare("INSERT INTO usage (provider, operation, unit, amount, day) VALUES ('mock', 'x', 'inr', ?, '2020-01-01')").bind(LIMITS.inrTotal - 0.1).run();
    const studio = createStudio({ db: env.DB, files: new MemoryFileStore(), providers: mockProviders(), mode: "mock", storyId: "s" });
    const stop = await studio.speak("x".repeat(100), "ta-IN", "v").catch(e => e);
    expect(stop).toBeInstanceOf(Paused);
    expect(stop).toMatchObject({ resumeAt: null, message: expect.stringContaining("Total limit") });
  });
});

describe("the bot check", () => {
  const post = async (path: string, body: unknown, cookie = "", e: object = {}) => app.request(`/api${path}`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) }, { ...env, ...e });
  const turnstile = (success: boolean) => { const f = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ success })); vi.stubGlobal("fetch", f); return f; };
  const guarded: [string, string, unknown][] = [["POST", "/requests", { id: BOOK, language: "hi-IN" }], ["POST", "/requests/search", { title: "x" }], ["POST", "/stories/godaan/hi-IN", {}], ["POST", "/books/godaan/clicks", { target: "free", language: "hi-IN" }], ["POST", "/push", {}]];
  it("guards every action", async () => {
    const never = turnstile(true), id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO users (id, verified_until) VALUES (?, '2020-01-01T00:00:00Z')").bind(id).run(); // expired
    for (const [, path, body] of guarded) for (const cookie of ["", `reader=${id}`, `reader=${crypto.randomUUID()}`]) {
      const r = await post(path, body, cookie);
      expect([r.status, (await r.json() as any).error.code], path).toEqual([403, "check_needed"]);
    }
    expect(never).not.toHaveBeenCalled();
  });
  it("accepts a passed check for an hour, without sending the visitor's address", async () => {
    const f = turnstile(true), r = await post("/verify", { token: "t" });
    expect(r.status).toBe(200);
    const cookie = r.headers.get("set-cookie")!;
    expect(cookie).toMatch(/^reader=[0-9a-f-]{36};.*HttpOnly.*SameSite=Lax/);
    expect(Object.keys(JSON.parse(f.mock.calls[0]![1]!.body as string)).sort()).toEqual(["response", "secret"]);
    expect((await post("/books/godaan/clicks", { target: "free", language: "hi-IN" }, cookie.split(";")[0])).status).toBe(204);
  });
  it("refuses a failed check, a missing token, and live mode without real keys", async () => {
    const f = turnstile(false);
    expect((await post("/verify", { token: "t" })).status).toBe(403);
    expect((await post("/verify", {})).status).toBe(403);
    turnstile(true);
    expect((await post("/verify", { token: "t" }, "", { PROVIDER_MODE: "live" })).status).toBe(403);
    expect(f).toHaveBeenCalledTimes(1);
    expect(await env.DB.prepare("SELECT count(*) AS n FROM users").first("n")).toBe(0);
  });
  it("explains a lookup that is down, and refuses odd input", async () => {
    const { cookie } = await visitor();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 503, headers: { "retry-after": "60" } })));
    expect((await post("/requests/search", { title: "Nirmala" }, cookie)).status).toBe(502);
    expect((await post("/requests", { id: BOOK, language: "hi-IN" }, cookie)).status).toBe(502);
    for (const body of [{}, { title: " " }, { title: "x".repeat(101) }, { title: "x", author: 5 }]) expect((await post("/requests/search", body, cookie)).status).toBe(400);
    for (const body of [{}, { id: "Q1|Q2", language: "hi-IN" }, { id: "https://x", language: "hi-IN" }]) expect((await post("/requests", body, cookie)).status).toBe(400);
  });
});

describe("phone notifications", () => {
  // RFC 8291, section 5 and appendix A.
  const receiver = { endpoint: "https://fcm.googleapis.com/x", p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" };
  const sender = { publicKey: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", privateKey: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", subject: "https://example.com" };
  it("encrypts exactly as the published standard does", async () => {
    const out = await encrypt("When I grow up, I want to be a watermelon", receiver, { salt: fromBase64Url("DGv6ra1nlYgDCS1FRnbzlw"), publicKey: fromBase64Url(sender.publicKey), privateKey: sender.privateKey });
    // The appendix prints the header (86 bytes) and the encrypted text separately.
    expect(toBase64Url(out.slice(0, 86))).toBe("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
    expect(toBase64Url(out.slice(86))).toBe("8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ");
    expect(await encrypt("same", receiver)).not.toEqual(await encrypt("same", receiver));
  });
  it("signs who is sending", async () => {
    const [, token, key] = /^vapid t=(.+), k=(.+)$/.exec(await authorization(receiver.endpoint, sender, 0))!;
    const [head, claims, signature] = token!.split(".") as [string, string, string];
    expect(JSON.parse(new TextDecoder().decode(fromBase64Url(claims)))).toEqual({ aud: "https://fcm.googleapis.com", exp: 43_200, sub: "https://example.com" });
    const verify = await crypto.subtle.importKey("raw", fromBase64Url(key!), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, verify, fromBase64Url(signature), new TextEncoder().encode(`${head}.${claims}`))).toBe(true);
  });
  it("accepts subscriptions only from real push services", async () => {
    const keys = { p256dh: receiver.p256dh, auth: receiver.auth };
    expect(parseSubscription({ endpoint: receiver.endpoint, keys })).toEqual(receiver);
    for (const endpoint of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://fcm.googleapis.com.evil.test/x", "https://fcm.googleapis.com:8443/x", "https://evilpush.apple.com/x", "nope", 5]) expect(parseSubscription({ endpoint, keys }), String(endpoint)).toBeNull();
    expect(parseSubscription({ endpoint: receiver.endpoint, keys: { ...keys, auth: "short" } })).toBeNull();
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    expect(await push({ ...receiver, endpoint: "https://evil.test/x" }, "x", sender)).toBe("gone");
    expect(f).not.toHaveBeenCalled();
  });
  it("goes to every requester who allowed it, once, and forgets dead subscriptions", async () => {
    const q = quiet(), [a, b, c] = await Promise.all([visitor(), visitor(), visitor()]);
    for (const p of [a!, b!, c!]) await requestBook(q.env, p.id, BOOK, "hi-IN", wiki());
    await saveSubscription(env.DB, a!.id, receiver);
    await saveSubscription(env.DB, b!.id, { ...receiver, endpoint: "https://web.push.apple.com/gone" });
    await finish("ready");
    const f = vi.fn(async (url: string, _init?: RequestInit) => new Response(null, { status: url.includes("gone") ? 410 : 201 })); vi.stubGlobal("fetch", f);
    const keyed = { ...env, VAPID_PUBLIC_KEY: sender.publicKey, VAPID_PRIVATE_KEY: sender.privateKey } as unknown as Env;
    expect(await pushWaiting(keyed, `${NIRMALA}-hi-IN`)).toBe(false);
    await pushWaiting(keyed, `${NIRMALA}-hi-IN`);
    expect(f.mock.calls.map(x => x[0]).sort()).toEqual([receiver.endpoint, "https://web.push.apple.com/gone"]);
    expect((await env.DB.prepare("SELECT endpoint FROM push_subscriptions").all()).results).toEqual([{ endpoint: receiver.endpoint }]);
  });
});

describe("the real text", () => {
  const page = (grade: number) => `<div data-page-quality="${grade}"><p>${"होरी ने कहा। ".repeat(50)}</p></div>`;
  const reads = (grade: number) => textSource(env.DB, { fetch: async () => new Response("no") }, async () => ({ parse: { text: { "*": page(grade) } } }));
  it("comes page by page for a requested book, and must be proofread", async () => {
    await requestBook(quiet().env, (await visitor()).id, BOOK, "hi-IN", wiki());
    expect(await reads(3).pages(NIRMALA)).toHaveLength(25);
    expect(await reads(3).text(NIRMALA, "25")).toContain("होरी ने कहा");
    await expect(reads(1).text(NIRMALA, "1")).rejects.toThrow(/not been proofread/);
    await expect(reads(3).text(NIRMALA, "26")).rejects.toThrow(Fatal);
  });
  it("of Pride and Prejudice comes from our own copy", async () => {
    const asked: string[] = [], source = textSource(env.DB, { fetch: async url => { asked.push(url); return new Response("It is a truth", { headers: { "content-type": "text/plain" } }); } }, async () => { throw new Error("no network"); });
    expect(await source.pages("pride-and-prejudice")).toHaveLength(61);
    expect(await source.text("pride-and-prejudice", "1")).toBe("It is a truth");
    expect(asked[0]).toMatch(/\/texts\/pride-and-prejudice\/1\.txt$/);
  });
});

describe("the whole journey in the real Workflow", () => {
  it("waits out a used-up quota as 'delayed', then finishes without redoing anything, and tells the requester", async () => {
    await using workflow = await introspectWorkflow(env.STORY);
    await workflow.modifyAll(async m => { await m.disableRetryDelays(); });
    const me = await visitor(), id = `${NIRMALA}-hi-IN`;
    await env.DB.prepare("INSERT INTO usage (provider, operation, unit, amount) VALUES ('mock', 'other', 'neurons', ?)").bind(LIMITS.neuronsPerDay - 250).run(); // room for two pictures
    expect(await requestBook(env, me.id, BOOK, "hi-IN", wiki())).toMatchObject({ state: "making" });
    await vi.waitFor(async () => expect((await listRequests(env, me.id))[0]!.status).toBe("delayed"), { timeout: 8_000, interval: 50 });
    const paused = (await listRequests(env, me.id))[0]!;
    expect(paused.resumesAt).toMatch(/T00:00:00/);
    expect((await listNotifications(env.DB, me.id)).unread).toBe(0);
    const calls = async () => (await env.DB.prepare("SELECT operation || ' ' || count(*) AS n FROM usage WHERE story_id = ? GROUP BY operation, unit ORDER BY 1").bind(id).all<{ n: string }>()).results.map(r => r.n);
    const before = await calls();

    await env.DB.prepare("UPDATE usage SET day = date(day, '-1 day')").run(); // the next day
    await startStory(env, NIRMALA, "hi-IN", { takeover: true });
    await vi.waitFor(async () => expect((await listNotifications(env.DB, me.id)).unread).toBe(1), { timeout: 8_000, interval: 50 });
    expect((await listRequests(env, me.id))[0]).toMatchObject({ status: "ready", title: "Nirmala", author: "Premchand" });
    const jobs = (await env.DB.prepare("SELECT stage, attempts FROM jobs WHERE story_id = ? AND attempts > 1").bind(id).all<{ stage: string }>()).results;
    expect(jobs.map(j => j.stage)).toEqual(["image:3"]); // only the picture that had to wait
    const compared = ["decide 5", "second compare 5"], written = ["llm bible 1", "llm cardcheck 1", "llm cards 1", "llm extract 2", "llm plan 1", "llm scene 5", "llm teaser 1"];
    expect(before).toEqual(["image 2", ...written, ...compared].sort());
    // Three more pictures and the narration. Nothing from before is asked for again.
    const after = await calls();
    expect(after.filter(c => !c.startsWith("listen"))).toEqual(["image 5", ...written, ...compared, "tts 6"].sort());
    expect(after.some(c => c.startsWith("listen"))).toBe(true);
    const story = (await (await app.request(`/api/stories/${NIRMALA}/hi-IN`, {}, env)).json() as any).manifest;
    expect([story.parts.story.length, story.cards.length, story.narratorLabel]).toEqual([5, 3, "AI portrayal of Premchand"]);
  });
});
