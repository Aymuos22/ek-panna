import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { beforeEach, describe, expect, it } from "vitest";
import { loginOf, passwordKey } from "../src/shared/password.ts";
import { SAMPLE_PERSON, randomToken, signIn, whoIs } from "../src/worker/accounts.ts";
import { LIMITS } from "../src/worker/config.ts";
import app, { isAdmin } from "../src/worker/index.ts";
import { mayTry, passwordSignIn, recover, signUp } from "../src/worker/passwords.ts";
import { runSeed, visitor } from "./setup.ts";

const MAIL = "asha@example.com", KEY = randomToken(), OTHER = randomToken();
const post = async (path: string, body: unknown, cookie: string, e: Env = env, ip = "1.1.1.1") => {
  const r = await app.request(`/api/account/${path}`, { method: "POST", headers: { cookie, "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify(body) }, e);
  const session = /session=([^;]+)/.exec(r.headers.getSetCookie().find(c => c.startsWith("session=")) ?? "")?.[1];
  return { status: r.status, session, json: (await r.json().catch(() => null)) as any, headers: r.headers };
};
const rows = async (table: string) => env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<number>("n");
const account = async (session: string) => ((await (await app.request("/api/account", { headers: { cookie: `session=${session}` } }, env)).json()) as any).account;

beforeEach(async () => {
  await env.DB.batch(["sign_in_tries", "requests", "sessions", "accounts", "users"].map(t => env.DB.prepare(`DELETE FROM ${t}`)));
  await runSeed();
});

describe("what the browser prepares", () => {
  it("treats the same address and password alike, however they were typed", async () => {
    expect(loginOf("  Asha@Example.COM ")).toBe(MAIL);
    for (const bad of ["", "asha", "a@b", "a b@c.de", "a@b@c.de", null, 5, `${"a".repeat(250)}@b.co`]) expect(loginOf(bad)).toBeNull();
    expect(await passwordKey(MAIL, "caf\u00e9 \u0915\u093c", 1_000)).toBe(await passwordKey(MAIL, "cafe\u0301 \u0958", 1_000));
    expect(await passwordKey(MAIL, "a", 1_000)).not.toBe(await passwordKey("b@example.com", "a", 1_000));
    expect(await passwordKey(MAIL, "a", 1_000)).toMatch(/^[\w-]{43}$/);
  });
  // Any change here would lock everyone out. The expected value was worked out separately, with Python's hashlib.
  it("never changes", async () => { expect(await passwordKey(MAIL, "correct horse", 1_000)).toBe("BGoDMe71f0-_LfbY9ZGEtyElUwkGEextf-lQfB4K8N8"); });
});

describe("an account with a password", () => {
  it("is made, opened again and brings the guest's requests along", async () => {
    const guest = await visitor();
    await env.DB.prepare("INSERT INTO requests (id, user_id, book_id, title, language) VALUES ('r', ?, 'godaan', 'Godaan', 'hi-IN')").bind(guest.id).run();
    const made = await post("sign-up", { email: " Asha@example.com", key: KEY }, guest.cookie);
    expect(made.status).toBe(201);
    expect(made.json.recovery).toMatch(/^([2-9A-Z]{5}-){4}[2-9A-Z]{5}$/);
    expect(made.headers.get("cache-control")).toBe("no-store");
    expect(await account(made.session!)).toEqual({ email: MAIL, name: null, by: "password", admin: false });
    expect(await env.DB.prepare("SELECT user_id FROM requests").first("user_id")).toBe((await whoIs(env.DB, made.session, null))!.id);
    const again = await post("sign-in", { email: MAIL, key: KEY }, (await visitor()).cookie);
    expect([again.status, (await account(again.session!)).email]).toEqual([204, MAIL]);
    expect(await rows("users")).toBe(1);
  });
  it("keeps neither the key nor the code", async () => {
    const { recovery } = (await signUp(env.DB, MAIL, KEY, null))!;
    const saved = JSON.stringify((await env.DB.prepare("SELECT * FROM accounts").all()).results);
    for (const secret of [KEY, recovery, recovery.replaceAll("-", "")]) expect(saved).not.toContain(secret);
  });
  it("says the same for a wrong password and an unknown address", async () => {
    await signUp(env.DB, MAIL, KEY, null);
    const { cookie } = await visitor(), a = await post("sign-in", { email: MAIL, key: OTHER }, cookie), b = await post("sign-in", { email: "no@example.com", key: KEY }, cookie);
    expect([a.status, a.json, a.session]).toEqual([b.status, b.json, b.session]);
    expect([a.status, a.session]).toEqual([401, undefined]);
  });
  it("cannot be made twice or taken over by signing up again", async () => {
    await signUp(env.DB, MAIL, KEY, null);
    const r = await post("sign-up", { email: MAIL.toUpperCase(), key: OTHER }, (await visitor()).cookie);
    expect([r.status, r.json.error.code, r.session]).toEqual([409, "taken", undefined]);
    expect(await passwordSignIn(env.DB, MAIL, OTHER, null)).toBeNull();
    expect(await passwordSignIn(env.DB, MAIL, KEY, null)).not.toBeNull();
  });
  it("is never joined to the Google account with the same address", async () => {
    const mine = (await signUp(env.DB, SAMPLE_PERSON.email, KEY, null))!.token, google = await signIn(env.DB, SAMPLE_PERSON, null);
    expect((await whoIs(env.DB, mine, null))!.id).not.toBe((await whoIs(env.DB, google, null))!.id);
  });
  it("is never an admin, whatever address was typed", async () => {
    const gate = new Hono<{ Bindings: Env }>().all("/", async c => c.json(await isAdmin(c))), e = { ...env, ADMIN_EMAILS: SAMPLE_PERSON.email };
    const ask = async (token: string) => (await gate.request("/", { headers: { cookie: `session=${token}` } }, e)).json();
    expect(await ask((await signUp(env.DB, SAMPLE_PERSON.email, KEY, null))!.token)).toBe(false);
    expect(await ask(await signIn(env.DB, SAMPLE_PERSON, null))).toBe(true);
  });
  it("needs a bot check, and is closed on a live site without one", async () => {
    for (const path of ["sign-up", "sign-in", "recover"]) expect((await post(path, { email: MAIL, key: KEY }, "")).json.error.code).toBe("check_needed");
    const live = { ...env, PROVIDER_MODE: "live" } as unknown as Env;
    expect(await (await app.request("/api/account", {}, live)).json()).toMatchObject({ password: false });
    expect(await (await app.request("/api/account", {}, { ...live, TURNSTILE_SITE_KEY: "a", TURNSTILE_SECRET: "b" } as Env)).json()).toMatchObject({ password: true, signIn: null });
  });
  it("refuses anything but an address and a prepared key", async () => {
    const { cookie } = await visitor();
    for (const body of [{}, { email: MAIL }, { email: MAIL, key: "password" }, { email: "x", key: KEY }, { email: [MAIL], key: KEY }]) expect((await post("sign-up", body, cookie)).status).toBe(400);
    expect(await rows("accounts")).toBe(0);
  });
});

describe("the recovery code", () => {
  it("sets a new password once, and signs every device out", async () => {
    const first = (await signUp(env.DB, MAIL, KEY, null))!;
    const r = await post("recover", { email: MAIL, code: first.recovery.toLowerCase().replaceAll("-", " "), key: OTHER }, (await visitor()).cookie);
    expect(r.status).toBe(200);
    expect(r.json.recovery).not.toBe(first.recovery);
    expect(await whoIs(env.DB, first.token, null)).toBeNull();
    expect((await account(r.session!)).email).toBe(MAIL);
    expect(await passwordSignIn(env.DB, MAIL, KEY, null)).toBeNull();
    expect(await passwordSignIn(env.DB, MAIL, OTHER, null)).not.toBeNull();
    expect(await recover(env.DB, MAIL, first.recovery, KEY, null)).toBeNull();
  });
  it("must be the right one", async () => {
    const { token } = (await signUp(env.DB, MAIL, KEY, null))!, { cookie } = await visitor();
    for (const code of ["", "AAAAA-AAAAA-AAAAA-AAAAA-AAAAA", undefined, "A".repeat(500)]) expect((await post("recover", { email: MAIL, code, key: OTHER }, cookie)).status).toBe(401);
    expect((await post("recover", { email: "no@example.com", code: "A", key: OTHER }, cookie)).status).toBe(401);
    expect(await whoIs(env.DB, token, null)).not.toBeNull();
  });
  it("is replaced only for someone who is signed in and knows the password", async () => {
    const { token, recovery } = (await signUp(env.DB, MAIL, KEY, null))!, cookie = `session=${token}`;
    expect((await post("recovery-code", { key: KEY }, "")).status).toBe(401);
    expect((await post("recovery-code", { key: OTHER }, cookie)).status).toBe(401);
    expect((await post("recovery-code", { key: KEY }, `session=${await signIn(env.DB, SAMPLE_PERSON, null)}`)).status).toBe(401);
    const { json } = await post("recovery-code", { key: KEY }, cookie);
    expect(await recover(env.DB, MAIL, recovery, OTHER, null)).toBeNull();
    expect(await recover(env.DB, MAIL, json.recovery, OTHER, null)).not.toBeNull();
  });
});

describe("guessing", () => {
  it("stops after ten tries at one address, even with the right password, and starts again later", async () => {
    await signUp(env.DB, MAIL, KEY, null);
    const { cookie } = await visitor(), go = (key: string, ip: string) => post("sign-in", { email: MAIL, key }, cookie, env, ip);
    // All at once and from different networks.
    const all = await Promise.all(Array.from({ length: LIMITS.triesPerLogin + 5 }, (_, i) => go(OTHER, `9.9.9.${i}`)));
    expect(all.filter(r => r.status === 401)).toHaveLength(LIMITS.triesPerLogin);
    expect((await go(KEY, "8.8.8.8")).status).toBe(429);
    await env.DB.prepare("UPDATE sign_in_tries SET at = at - 901").run();
    expect((await go(KEY, "8.8.8.8")).status).toBe(204);
    expect(await rows("sign_in_tries")).toBe(1); // the old tries are gone, and success clears the count for this address
  });
  it("stops one network that tries many addresses, and counts an IPv6 home as one", async () => {
    let allowed = 0;
    for (let i = 0; i < LIMITS.triesPerNetwork + 3; i++) if (await mayTry(env.DB, `p${i}@example.com`, `2001:db8:1:2::${i}`)) allowed++;
    expect(allowed).toBe(LIMITS.triesPerNetwork);
    expect(await mayTry(env.DB, "z@example.com", "2001:db8:1:3::1")).toBe(true);
  });
  it("stores no addresses", async () => {
    await mayTry(env.DB, MAIL, "1.2.3.4");
    expect(JSON.stringify((await env.DB.prepare("SELECT who FROM sign_in_tries").all()).results)).not.toMatch(/asha|1\.2\.3\.4/);
  });
});

it("moving to the new table keeps Google accounts", async () => {
  const user = (await whoIs(env.DB, await signIn(env.DB, SAMPLE_PERSON, null), null))!.id;
  const sql = env.TEST_MIGRATIONS.find(m => m.name.startsWith("0010"))!.queries;
  await env.DB.prepare("DROP TABLE sign_in_tries").run();
  await env.DB.batch(sql.map(q => env.DB.prepare(q)));
  expect(await env.DB.prepare("SELECT user_id, email FROM accounts").all().then(r => r.results)).toEqual([{ user_id: user, email: SAMPLE_PERSON.email }]);
});
