import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SAMPLE_PERSON, deleteAccount, isAdminEmail, readIdToken, signIn, whoIs } from "../src/worker/accounts.ts";
import app, { isAdmin } from "../src/worker/index.ts";
import { toBase64Url } from "../src/worker/webpush.ts";
import { runSeed, visitor } from "./setup.ts";

const KEYS = { ...env, PROVIDER_MODE: "live", GOOGLE_CLIENT_ID: "app", GOOGLE_CLIENT_SECRET: "secret" } as unknown as Env;
const HI = "godaan-hi-IN", BN = "godaan-bn-IN";
const jwt = (claims: object) => `h.${toBase64Url(new TextEncoder().encode(JSON.stringify(claims)))}.s`;
const claims = (nonce: string, change: object = {}) => ({ iss: "https://accounts.google.com", aud: "app", exp: Date.now() / 1_000 + 3_600, nonce, sub: "42", email: "asha@example.com", email_verified: true, name: "आशा", ...change });

/** A browser: keeps the cookies it is given. */
function browser(e: Env = env, jar: Record<string, string> = {}) {
  const call = async (path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}) => {
    const r = await app.request(path, { method, headers: { cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; "), ...(body !== undefined && { "content-type": "application/json" }), ...headers }, ...(body !== undefined && { body: JSON.stringify(body) }) }, e);
    for (const c of r.headers.getSetCookie()) { const [, k, v] = /^([^=]+)=([^;]*)/.exec(c)!; if (v && !/max-age=0/i.test(c)) jar[k!] = v; else delete jar[k!]; }
    return r;
  };
  const account = async () => ((await (await call("/api/account")).json()) as any).account;
  const signInHere = async () => call((await call("/api/auth/google")).headers.get("location")!);
  return { jar, call, account, signIn: signInHere };
}
const count = async (table: string, user: string) => env.DB.prepare(`SELECT count(*) AS n FROM ${table} WHERE user_id = ?`).bind(user).first<number>("n");
const run = (sql: string, ...v: unknown[]) => env.DB.prepare(sql).bind(...v).run();
const ask = (user: string, language: string, status = "queued") => run("INSERT INTO requests (id, user_id, book_id, title, language, status) VALUES (?, ?, 'godaan', 'Godaan', ?, ?)", `${user}-${language}`, user, language, status);
const userOf = async (token: string) => (await whoIs(env.DB, token, null))!.id;

beforeEach(async () => {
  await env.DB.batch(["push_subscriptions", "notifications", "requests", "link_clicks", "feedback", "sessions", "accounts", "users", "flashcards", "jobs", "scenes", "stories"].map(t => env.DB.prepare(`DELETE FROM ${t}`)));
  await runSeed();
  await run("INSERT INTO stories (id, book_id, language, status) VALUES (?, 'godaan', 'hi-IN', 'ready'), (?, 'godaan', 'bn-IN', 'ready')", HI, BN);
});
afterEach(() => vi.unstubAllGlobals());

describe("signing in", () => {
  it("uses a pretend account in sample mode, and signs out again", async () => {
    const b = browser();
    expect(await b.account()).toBeNull();
    expect((await b.signIn()).headers.get("location")).toBe("/account");
    expect(await b.account()).toEqual({ email: SAMPLE_PERSON.email, name: SAMPLE_PERSON.name, by: "google", admin: false });
    const copy = browser(env, { ...b.jar });
    expect((await b.call("/api/account/sign-out", "POST", {})).status).toBe(204);
    expect(b.jar).toEqual({});
    expect(await copy.account()).toBeNull(); // the session itself is over, not just the cookie
  });
  it("does not exist in live mode without both Google keys", async () => {
    for (const keys of [{}, { GOOGLE_CLIENT_ID: "app" }, { GOOGLE_CLIENT_SECRET: "s" }]) {
      const b = browser({ ...env, PROVIDER_MODE: "live", ...keys } as unknown as Env);
      expect(await (await b.call("/api/account")).json()).toEqual({ signIn: null, password: false, account: null });
      expect((await b.call("/api/auth/google")).status).toBe(404);
      expect((await b.call("/api/auth/google/callback?code=sample&state=x")).headers.get("location")).toBe("/account?signin=failed");
    }
  });
  it("sends people to Google and reads who they are from its answer", async () => {
    const b = browser(KEYS), to = new URL((await b.call("https://kitabe.test/api/auth/google")).headers.get("location")!), q = to.searchParams;
    expect(to.origin + to.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(q)).toMatchObject({ client_id: "app", redirect_uri: "https://kitabe.test/api/auth/google/callback", response_type: "code", scope: "openid email profile" });
    expect(to.href).not.toContain("secret");
    const google = vi.fn(async (_: string, init: RequestInit) => { void init; return Response.json({ id_token: jwt(claims(q.get("nonce")!)) }); }); vi.stubGlobal("fetch", google);
    const r = await b.call(`https://kitabe.test/api/auth/google/callback?code=c&state=${q.get("state")}`);
    expect(r.headers.get("location")).toBe("/account");
    expect(r.headers.getSetCookie().find(c => c.startsWith("session="))).toMatch(/HttpOnly.*Secure.*SameSite=Lax|Secure.*HttpOnly.*SameSite=Lax/i);
    expect(Object.fromEntries(google.mock.calls[0]![1].body as URLSearchParams)).toEqual({ code: "c", client_id: "app", client_secret: "secret", redirect_uri: "https://kitabe.test/api/auth/google/callback", grant_type: "authorization_code" });
    expect(await b.account()).toEqual({ email: "asha@example.com", name: "आशा", by: "google", admin: false });
  });
  it("refuses a wrong, missing or reused state without asking Google", async () => {
    const google = vi.fn(); vi.stubGlobal("fetch", google);
    const b = browser(KEYS);
    await b.call("/api/auth/google");
    const { signin } = b.jar, state = signin!.split(".")[0];
    const failed = "/account?signin=failed", at = async (x: typeof b, query: string) => (await x.call(`/api/auth/google/callback?${query}`)).headers.get("location");
    expect(await at(browser(KEYS, { signin: signin! }), "code=c&state=other")).toBe(failed);
    expect(await at(browser(KEYS), `code=c&state=${state}`)).toBe(failed);
    expect(await at(b, `error=access_denied&state=${state}`)).toBe("/account?signin=cancelled");
    expect(await at(b, `code=c&state=${state}`)).toBe(failed); // the cookie works once
    expect(google).not.toHaveBeenCalled();
  });
  it("signs nobody in when Google says no", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ error: "invalid_grant" }, { status: 400 }));
    const b = browser(KEYS), state = new URL((await b.call("/api/auth/google")).headers.get("location")!).searchParams.get("state");
    expect((await b.call(`/api/auth/google/callback?code=c&state=${state}`)).headers.get("location")).toBe("/account?signin=failed");
    expect(b.jar.session).toBeUndefined();
  });
  it.each<[string, object]>([
    ["another issuer", { iss: "https://evil.test" }], ["another app", { aud: "other" }], ["an expired token", { exp: 1 }], ["another nonce", { nonce: "x" }],
    ["an unverified email", { email_verified: false }], ["no account number", { sub: "" }],
  ])("refuses %s", (_, change) => { expect(() => readIdToken(jwt(claims("n", change)), "app", "n")).toThrow(); });
  it("refuses a missing or broken token", () => { for (const t of [undefined, "", "a.b.c"]) expect(() => readIdToken(t, "app", "n")).toThrow(); });
});

describe("sessions", () => {
  it("stores no usable token, and ends after 30 days", async () => {
    const token = await signIn(env.DB, SAMPLE_PERSON, null);
    const row = await env.DB.prepare("SELECT token_hash, julianday(expires_at) - julianday('now') AS days FROM sessions").first<{ token_hash: string; days: number }>();
    expect(row!.token_hash).not.toBe(token);
    expect(row!.days).toBeCloseTo(30, 1);
    expect(await whoIs(env.DB, row!.token_hash, null)).toBeNull();
    await run("UPDATE sessions SET expires_at = '2020-01-01T00:00:00Z'");
    expect(await whoIs(env.DB, token, null)).toBeNull();
  });
  it("never opens an account with a guest cookie", async () => {
    const id = await userOf(await signIn(env.DB, SAMPLE_PERSON, null));
    expect(await whoIs(env.DB, undefined, id)).toBeNull();
    expect(await whoIs(env.DB, "wrong", id)).toBeNull();
    expect(await (await browser(env, { reader: id }).call("/api/requests")).json()).toEqual({ requests: [] });
  });
  it("keeps one account per Google account, even when the email changes", async () => {
    const a = await userOf(await signIn(env.DB, SAMPLE_PERSON, null)), b = await userOf(await signIn(env.DB, { ...SAMPLE_PERSON, email: "new@example.com" }, null));
    expect(b).toBe(a);
    expect(await env.DB.prepare("SELECT (SELECT count(*) FROM users) AS users, (SELECT email FROM accounts) AS email").first()).toEqual({ users: 1, email: "new@example.com" });
    expect(await userOf(await signIn(env.DB, { ...SAMPLE_PERSON, googleId: "other" }, null))).not.toBe(a);
  });
});

describe("a guest's things", () => {
  it("move to the account, and the guest's ID stops working", async () => {
    const guest = await visitor();
    await ask(guest.id, "hi-IN");
    await run("INSERT INTO notifications (id, user_id, request_id, story_id, message) VALUES ('n', ?, ?, ?, 'm')", guest.id, `${guest.id}-hi-IN`, HI);
    await run("INSERT INTO feedback (user_id, story_id, stars) VALUES (?, ?, 5)", guest.id, HI);
    await run("INSERT INTO link_clicks (book_id, user_id, target) VALUES ('godaan', ?, 'free')", guest.id);
    await run("INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES ('e', ?, 'p', 'a')", guest.id);
    const b = browser(env, { reader: guest.id });
    await b.signIn();
    expect(b.jar.reader).toBeUndefined();
    expect(((await (await b.call("/api/requests")).json()) as any).requests).toHaveLength(1);
    const id = await userOf(b.jar.session!);
    for (const t of ["requests", "notifications", "feedback", "link_clicks", "push_subscriptions"]) expect([t, await count(t, id), await count(t, guest.id)]).toEqual([t, 1, 0]);
    // The bot check that was just passed still counts.
    expect((await b.call(`/api/stories/godaan/hi-IN/feedback`, "PUT", { stars: 4 })).status).not.toBe(403);
    expect(((await (await browser(env, { reader: guest.id }).call("/api/requests")).json()) as any).requests).toEqual([]);
  });
  it("join what the account already has, without doubles", async () => {
    const id = await userOf(await signIn(env.DB, SAMPLE_PERSON, null)), { id: guest } = await visitor();
    await ask(id, "hi-IN", "failed"); await ask(guest, "hi-IN"); await ask(guest, "bn-IN", "ready");
    await run("INSERT INTO notifications (id, user_id, request_id, story_id, message) VALUES ('n', ?, ?, ?, 'm')", guest, `${guest}-hi-IN`, HI);
    const say = (user: string, story: string, stars: number, at: string) => run("INSERT INTO feedback (user_id, story_id, stars, updated_at) VALUES (?, ?, ?, ?)", user, story, stars, at);
    await say(id, HI, 1, "2026-01-01T00:00:00Z"); await say(guest, HI, 5, "2026-02-01T00:00:00Z");
    await say(id, BN, 2, "2026-02-01T00:00:00Z"); await say(guest, BN, 4, "2026-01-01T00:00:00Z");
    await signIn(env.DB, SAMPLE_PERSON, guest);
    expect((await env.DB.prepare("SELECT language, status FROM requests WHERE user_id = ? ORDER BY 1").bind(id).all()).results).toEqual([{ language: "bn-IN", status: "ready" }, { language: "hi-IN", status: "queued" }]);
    expect((await env.DB.prepare("SELECT story_id AS s, stars FROM feedback ORDER BY 1").all()).results).toEqual([{ s: BN, stars: 2 }, { s: HI, stars: 5 }]);
    expect(await count("notifications", id)).toBe(1);
    expect(await env.DB.prepare("SELECT 1 FROM users WHERE id = ?").bind(guest).first()).toBeNull();
  });
});

describe("leaving", () => {
  it("stops this device's notifications on sign-out, and leaves other devices alone", async () => {
    const b = browser(); await b.signIn();
    const id = await userOf(b.jar.session!), phone = await signIn(env.DB, SAMPLE_PERSON, null);
    await run("INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES ('here', ?1, 'p', 'a'), ('phone', ?1, 'p', 'a')", id);
    await b.call("/api/account/sign-out", "POST", { endpoint: "here" });
    expect((await env.DB.prepare("SELECT endpoint FROM push_subscriptions").all()).results).toEqual([{ endpoint: "phone" }]);
    expect((await whoIs(env.DB, phone, null))?.id).toBe(id);
  });
  it("deletes everything about the person, and keeps click totals", async () => {
    const b = browser(); await b.signIn();
    const id = await userOf(b.jar.session!);
    await ask(id, "hi-IN");
    await run("INSERT INTO notifications (id, user_id, request_id, story_id, message) VALUES ('n', ?, ?, ?, 'm')", id, `${id}-hi-IN`, HI);
    await run("INSERT INTO feedback (user_id, story_id, stars) VALUES (?, ?, 5)", id, HI);
    await run("INSERT INTO link_clicks (book_id, user_id, target) VALUES ('godaan', ?, 'free')", id);
    await run("INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES ('e', ?, 'p', 'a')", id);
    expect((await b.call("/api/account/delete", "POST", {})).status).toBe(204);
    for (const t of ["users", "accounts", "sessions", "requests", "notifications", "feedback", "push_subscriptions"]) expect([t, await env.DB.prepare(`SELECT count(*) AS n FROM ${t}`).first<number>("n")]).toEqual([t, 0]);
    expect(await env.DB.prepare("SELECT count(*) AS n, count(user_id) AS named FROM link_clicks").first()).toEqual({ n: 1, named: 0 });
  });
  it("needs a session, and JSON that another website cannot send", async () => {
    expect((await browser().call("/api/account/delete", "POST", {})).status).toBe(401);
    const b = browser(); await b.signIn();
    expect((await b.call("/api/account/delete", "POST")).status).toBe(400);
    expect(await b.account()).not.toBeNull();
    await deleteAccount(env.DB, await userOf(b.jar.session!));
    expect(await b.account()).toBeNull();
  });
});

describe("admins", () => {
  // Local development leaves the admin pages open, so the check itself is asked.
  const gate = new Hono<{ Bindings: Env }>().all("/", async c => c.json(await isAdmin(c)));
  const allowed = async (emails: string, session?: string, init: RequestInit = {}) =>
    (await gate.request("/", { ...init, headers: { ...(session && { cookie: `session=${session}` }), ...init.headers } }, { ...env, ADMIN_EMAILS: emails })).json();
  it("are the accounts on the list, and nobody when it is empty", async () => {
    const token = await signIn(env.DB, SAMPLE_PERSON, null);
    expect(await allowed(" Someone@example.com, READER@example.com ", token)).toBe(true);
    for (const emails of ["", ",", "other@example.com", "xreader@example.com"]) expect(await allowed(emails, token)).toBe(false);
    expect(await allowed(SAMPLE_PERSON.email)).toBe(false);
    expect(await allowed(SAMPLE_PERSON.email, "forged")).toBe(false);
    expect(isAdminEmail(env, "")).toBe(false);
  });
  it("can change things only with JSON", async () => {
    const token = await signIn(env.DB, SAMPLE_PERSON, null);
    expect(await allowed(SAMPLE_PERSON.email, token, { method: "POST" })).toBe(false);
    expect(await allowed(SAMPLE_PERSON.email, token, { method: "POST", headers: { "content-type": "application/json" } })).toBe(true);
  });
});
