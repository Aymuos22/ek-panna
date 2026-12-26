import type { Account } from "../shared/api.ts";
import { isSample } from "./stories.ts";
import { fromBase64Url, toBase64Url } from "./webpush.ts";

export const SESSION_DAYS = 30;
export type Person = { googleId: string; email: string; name: string | null };
type Settings = { GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string; ADMIN_EMAILS?: string };

/** With both Google keys: Google. Without them: a pretend account in sample mode, and no sign-in at all in live mode. */
export function signInWith(env: Env): { kind: "google"; id: string; secret: string } | { kind: "sample" } | null {
  const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret } = env as unknown as Settings;
  if (id && secret) return { kind: "google", id, secret };
  return isSample(env) ? { kind: "sample" } : null;
}
export const SAMPLE_PERSON: Person = { googleId: "sample", email: "reader@example.com", name: "Sample reader" };

export const randomToken = () => toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
export const hash = async (token: string) => toBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))));

// Written from https://developers.google.com/identity/openid-connect/openid-connect (read 25 Dec 2026).
export function googleAddress(clientId: string, redirect: string, state: string, nonce: string): string {
  const q = { client_id: clientId, redirect_uri: redirect, response_type: "code", scope: "openid email profile", state, nonce, prompt: "select_account" };
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams(q)}`;
}

/** Swaps Google's one-time code for the person's identity. Throws if anything about the answer is off. */
export async function askGoogle(keys: { id: string; secret: string }, code: string, redirect: string, nonce: string): Promise<Person> {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ code, client_id: keys.id, client_secret: keys.secret, redirect_uri: redirect, grant_type: "authorization_code" }),
  });
  if (!r.ok) throw new Error(`Google answered ${r.status}: ${(await r.json<{ error?: string }>().catch(() => null))?.error ?? ""}`);
  return readIdToken((await r.json<{ id_token?: string }>()).id_token, keys.id, nonce);
}

/** The token came straight from Google over HTTPS, so its claims are checked and its signature need not be. Never use this on a token a browser sent. */
export function readIdToken(token: string | undefined, clientId: string, nonce: string, now = Date.now()): Person {
  const c = JSON.parse(new TextDecoder().decode(fromBase64Url(token?.split(".")[1] ?? ""))) as Record<string, unknown>;
  if (c.iss !== "https://accounts.google.com" && c.iss !== "accounts.google.com") throw new Error("wrong issuer");
  if (c.aud !== clientId) throw new Error("meant for another app");
  if (typeof c.exp !== "number" || c.exp * 1_000 <= now) throw new Error("expired");
  if (!nonce || c.nonce !== nonce) throw new Error("wrong nonce");
  if (typeof c.sub !== "string" || !c.sub) throw new Error("no account number");
  if (typeof c.email !== "string" || (c.email_verified !== true && c.email_verified !== "true")) throw new Error("email not verified");
  return { googleId: c.sub, email: c.email, name: typeof c.name === "string" ? c.name.slice(0, 100) : null };
}

const NOW = "strftime('%Y-%m-%dT%H:%M:%SZ','now')";

/** Who is asking. A guest's ID that belongs to an account is ignored: accounts open only with a session. */
export async function whoIs(db: D1Database, session: string | undefined, guest: string | null): Promise<{ id: string; signedIn: boolean } | null> {
  if (!session) {
    if (!guest) return null;
    return (await db.prepare("SELECT 1 FROM accounts WHERE user_id = ?").bind(guest).first()) ? null : { id: guest, signedIn: false };
  }
  const r = await db.prepare(`SELECT (SELECT user_id FROM sessions WHERE token_hash = ?1 AND expires_at > ${NOW}) AS account, EXISTS (SELECT 1 FROM accounts WHERE user_id = ?2) AS taken`)
    .bind(await hash(session), guest).first<{ account: string | null; taken: number }>();
  if (r?.account) return { id: r.account, signedIn: true };
  return guest && !r?.taken ? { id: guest, signedIn: false } : null;
}

/** Finds or makes the account and signs in.
 * The account gets its own ID, never the guest's, so an old guest cookie cannot open it. */
export async function signIn(db: D1Database, person: Person, guest: string | null): Promise<string> {
  const fresh = crypto.randomUUID();
  const made = await db.batch<{ user_id: string }>([
    db.prepare("INSERT INTO users (id) VALUES (?)").bind(fresh),
    db.prepare(`INSERT INTO accounts (user_id, google_id, email, name) VALUES (?, ?, ?, ?)
      ON CONFLICT (google_id) DO UPDATE SET email = excluded.email, name = excluded.name RETURNING user_id`).bind(fresh, person.googleId, person.email, person.name),
    db.prepare("DELETE FROM users WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM accounts WHERE user_id = ?1)").bind(fresh),
  ]);
  return openSession(db, made[1]!.results[0]!.user_id, guest);
}

/** Moves the guest's things into the account and returns a new session token. */
export async function openSession(db: D1Database, user: string, guest: string | null): Promise<string> {
  const token = randomToken();
  await db.batch([
    ...(guest && guest !== user ? moveGuest(db, guest, user) : []),
    db.prepare(`DELETE FROM sessions WHERE expires_at <= ${NOW}`),
    db.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%SZ','now','+${SESSION_DAYS} days'))`).bind(await hash(token), user),
  ]);
  return token;
}

/** One request and one opinion per person and story: where both have one, the request still being made and the newer opinion win. */
function moveGuest(db: D1Database, guest: string, user: string): D1PreparedStatement[] {
  return [
    `UPDATE requests SET status = 'queued', reason = NULL WHERE user_id = ?2 AND status = 'failed' AND EXISTS
      (SELECT 1 FROM requests g WHERE g.user_id = ?1 AND g.book_id = requests.book_id AND g.language = requests.language AND g.status NOT IN ('ready','failed'))`,
    "UPDATE OR IGNORE requests SET user_id = ?2 WHERE user_id = ?1",
    "UPDATE notifications SET user_id = ?2, request_id = CASE WHEN request_id IN (SELECT id FROM requests WHERE user_id = ?1) THEN NULL ELSE request_id END WHERE user_id = ?1",
    "DELETE FROM requests WHERE user_id = ?1 AND ?2 = ?2",
    `DELETE FROM feedback WHERE user_id = ?2 AND EXISTS (SELECT 1 FROM feedback g WHERE g.user_id = ?1 AND g.story_id = feedback.story_id AND g.updated_at >= feedback.updated_at)`,
    "UPDATE OR IGNORE feedback SET user_id = ?2 WHERE user_id = ?1",
    "DELETE FROM feedback WHERE user_id = ?1 AND ?2 = ?2",
    "UPDATE link_clicks SET user_id = ?2 WHERE user_id = ?1",
    "UPDATE voice_uses SET user_id = ?2 WHERE user_id = ?1",
    "UPDATE push_subscriptions SET user_id = ?2 WHERE user_id = ?1",
    "UPDATE chats SET user_id = ?2 WHERE user_id = ?1",
    "UPDATE chat_uses SET user_id = ?2 WHERE user_id = ?1",
    "UPDATE users SET verified_until = max(coalesce(verified_until, ''), coalesce((SELECT verified_until FROM users WHERE id = ?1), '')) WHERE id = ?2",
    "DELETE FROM users WHERE id = ?1 AND ?2 = ?2",
  ].map(sql => db.prepare(sql).bind(guest, user));
}

export async function readAccount(env: Env, user: string): Promise<Account | null> {
  const a = await env.DB.prepare("SELECT email, name, google_id IS NOT NULL AS google FROM accounts WHERE user_id = ?").bind(user).first<{ email: string; name: string | null; google: number }>();
  // Only Google has checked that the address is theirs. Anyone can type an admin's address when making a password account.
  return a && { email: a.email, name: a.name, by: a.google ? "google" : "password", admin: !!a.google && isAdminEmail(env, a.email) };
}
/** ADMIN_EMAILS: addresses separated by commas. Nobody is an admin when it is empty. */
export const isAdminEmail = (env: Env, email: string) =>
  ((env as unknown as Settings).ADMIN_EMAILS ?? "").split(",").map(e => e.trim().toLowerCase()).filter(Boolean).includes(email.toLowerCase());

/** Ends this session. The device's phone notifications stop too, since the next person to use it may be someone else. */
export async function signOut(db: D1Database, session: string, user: string, endpoint: unknown) {
  await db.batch([
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await hash(session)),
    db.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?").bind(user, typeof endpoint === "string" ? endpoint : ""),
  ]);
}
/** Clicks on book links stay in the totals, with nobody's name on them. Sessions and devices go with the user. */
export const deleteAccount = (db: D1Database, user: string) => db.batch([
  "DELETE FROM notifications WHERE user_id = ?", "DELETE FROM requests WHERE user_id = ?", "DELETE FROM feedback WHERE user_id = ?",
  "UPDATE link_clicks SET user_id = NULL WHERE user_id = ?", "DELETE FROM users WHERE id = ?",
].map(sql => db.prepare(sql).bind(user)));
