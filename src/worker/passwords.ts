import { hash, openSession, randomToken } from "./accounts.ts";
import { LIMITS } from "./config.ts";

/** What the browser sends is already stretched (shared/password.ts) and too long to guess, so one quick salted hash is enough here. */
const keyHash = (salt: string, key: string) => hash(`${salt}.${key}`);
const same = (a: string, b: string) => { const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b); return x.length === y.length && crypto.subtle.timingSafeEqual(x, y); };

// No 0, 1, I, L, O or U, which are easy to misread. 25 of these 30 letters give about 122 bits.
const LETTERS = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
function newCode(): string {
  let code = "";
  while (code.length < 25) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 240 && code.length < 25) code += LETTERS[b % 30];
  return code.match(/.{5}/g)!.join("-");
}
const codeHash = (code: string) => hash(code.toUpperCase().replace(/[^A-Z0-9]/g, ""));

/** Counts this try and says whether it may go ahead. Counting comes first, so many tries at once cannot slip through. */
export async function mayTry(db: D1Database, login: string | null, address: string): Promise<boolean> {
  const now = Math.floor(Date.now() / 1_000), since = now - 15 * 60;
  const add = async (who: string, limit: number) => db.prepare(`INSERT INTO sign_in_tries (who, at) SELECT ?1, ?2 WHERE (SELECT count(*) FROM sign_in_tries WHERE who = ?1 AND at > ?3) < ?4 RETURNING id`).bind(await hash(who), now, since, limit);
  const [, ...added] = await db.batch([
    db.prepare("DELETE FROM sign_in_tries WHERE at <= ?").bind(since),
    await add(`from:${network(address)}`, LIMITS.triesPerNetwork),
    ...(login ? [await add(`for:${login}`, LIMITS.triesPerLogin)] : []),
  ]);
  return added.every(r => r.results.length === 1);
}
/** One home has a whole /64 of IPv6 addresses. */
const network = (address: string) => (address.includes(":") ? address.split(":").slice(0, 4).join(":") : address);
const forgiveTries = async (db: D1Database, login: string) => db.prepare("DELETE FROM sign_in_tries WHERE who = ?").bind(await hash(`for:${login}`)).run();

export type Opened = { token: string; recovery: string };
/** null: the address already has an account. */
export async function signUp(db: D1Database, login: string, key: string, guest: string | null): Promise<Opened | null> {
  const id = crypto.randomUUID(), salt = randomToken(), recovery = newCode();
  const made = await db.batch<{ user_id: string }>([
    db.prepare("INSERT INTO users (id) VALUES (?)").bind(id),
    db.prepare("INSERT INTO accounts (user_id, email, login, salt, password_hash, recovery_hash) VALUES (?1, ?2, ?2, ?3, ?4, ?5) ON CONFLICT (login) DO NOTHING RETURNING user_id")
      .bind(id, login, salt, await keyHash(salt, key), await codeHash(recovery)),
    db.prepare("DELETE FROM users WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM accounts WHERE user_id = ?1)").bind(id),
  ]);
  return made[1]!.results.length ? { token: await openSession(db, id, guest), recovery } : null;
}

type Row = { user_id: string; login: string; salt: string; password_hash: string; recovery_hash: string };
const byLogin = (db: D1Database, login: string) => db.prepare("SELECT user_id, login, salt, password_hash, recovery_hash FROM accounts WHERE login = ?").bind(login).first<Row>();

/** null for a wrong password and for an unknown address alike. Returns a session token. */
export async function passwordSignIn(db: D1Database, login: string, key: string, guest: string | null): Promise<string | null> {
  const a = await byLogin(db, login);
  if (!same(await keyHash(a?.salt ?? "none", key), a?.password_hash ?? "") || !a) return null;
  await forgiveTries(db, login);
  return openSession(db, a.user_id, guest);
}

/** Sets a new password with the recovery code. The code works once, and every device is signed out. */
export async function recover(db: D1Database, login: string, code: string, key: string, guest: string | null): Promise<Opened | null> {
  const a = await byLogin(db, login), used = await codeHash(code);
  if (!same(used, a?.recovery_hash ?? "") || !a) return null;
  const salt = randomToken(), recovery = newCode();
  const [changed] = await db.batch([
    db.prepare("UPDATE accounts SET salt = ?, password_hash = ?, recovery_hash = ? WHERE user_id = ? AND recovery_hash = ? RETURNING user_id").bind(salt, await keyHash(salt, key), await codeHash(recovery), a.user_id, used),
    db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(a.user_id),
  ]);
  if (!changed!.results.length) return null; // the same code was used a moment ago
  await forgiveTries(db, login);
  return { token: await openSession(db, a.user_id, guest), recovery };
}

export const loginFor = (db: D1Database, user: string) => db.prepare("SELECT login FROM accounts WHERE user_id = ?").bind(user).first<string>("login");
/** A new code for someone signed in who types their password again. The old code stops working. */
export async function replaceCode(db: D1Database, login: string, key: string): Promise<string | null> {
  const a = await byLogin(db, login);
  if (!a || !same(await keyHash(a.salt, key), a.password_hash)) return null;
  const recovery = newCode();
  await db.prepare("UPDATE accounts SET recovery_hash = ? WHERE user_id = ?").bind(await codeHash(recovery), a.user_id).run();
  await forgiveTries(db, login);
  return recovery;
}
