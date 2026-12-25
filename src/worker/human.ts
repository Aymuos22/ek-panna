import { isSample } from "./stories.ts";

/** Cloudflare's published test keys always pass. They are used only while everything is free. */
const TEST = { site: "1x00000000000000000000AA", secret: "1x0000000000000000000000000000000AA" };
export function turnstileKeys(env: Env): { site: string; secret: string } | null {
  const e = env as unknown as { TURNSTILE_SITE_KEY?: string; TURNSTILE_SECRET?: string };
  if (e.TURNSTILE_SITE_KEY && e.TURNSTILE_SECRET) return { site: e.TURNSTILE_SITE_KEY, secret: e.TURNSTILE_SECRET };
  return isSample(env) ? TEST : null;
}

export async function passesTurnstile(env: Env, token: unknown): Promise<boolean> {
  const keys = turnstileKeys(env);
  if (!keys || typeof token !== "string" || !token || token.length > 2_048) return false;
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ secret: keys.secret, response: token }), signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  return r?.ok ? (await r.json<{ success?: boolean }>()).success === true : false;
}

/** A passed check covers the next hour, because each Turnstile token works only once. */
export const rememberHuman = (db: D1Database, user: string) =>
  db.prepare(`INSERT INTO users (id, verified_until) VALUES (?1, strftime('%Y-%m-%dT%H:%M:%SZ','now','+1 hour'))
    ON CONFLICT (id) DO UPDATE SET verified_until = excluded.verified_until`).bind(user).run();
export const isHuman = async (db: D1Database, user: string) =>
  (await db.prepare("SELECT 1 FROM users WHERE id = ? AND verified_until > strftime('%Y-%m-%dT%H:%M:%SZ','now')").bind(user).first()) !== null;
