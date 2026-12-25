import type { Notification as Note } from "../shared/api.ts";
import { languageName } from "../shared/languages.ts";
import { type PushKeys, type Subscription, isPushService, push } from "./webpush.ts";

type Secrets = { VAPID_PUBLIC_KEY?: string; VAPID_PRIVATE_KEY?: string; VAPID_SUBJECT?: string };
export function pushKeys(env: Env): PushKeys | null {
  const s = env as unknown as Secrets;
  return s.VAPID_PUBLIC_KEY && s.VAPID_PRIVATE_KEY ? { publicKey: s.VAPID_PUBLIC_KEY, privateKey: s.VAPID_PRIVATE_KEY, subject: s.VAPID_SUBJECT ?? "https://example.com" } : null;
}

/** Tells everyone who asked for this story how it ended. Both changes happen together, so a repeat tells nobody twice. */
export async function notifyRequesters(env: Env, storyId: string) {
  const s = await env.DB.prepare("SELECT s.book_id, s.language, s.status, b.title FROM stories s JOIN books b ON b.id = s.book_id WHERE s.id = ?")
    .bind(storyId).first<{ book_id: string; language: string; status: string; title: string }>();
  if (!s || (s.status !== "ready" && s.status !== "failed")) return;
  const name = languageName(s.language);
  const message = s.status === "ready" ? `${s.title} is ready in ${name}.` : `We couldn't finish ${s.title} in ${name}.`;
  const whose = "book_id = ? AND language = ? AND status != ?";
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO notifications (id, user_id, request_id, story_id, message) SELECT lower(hex(randomblob(16))), user_id, id, ?, ? FROM requests WHERE ${whose}`)
      .bind(storyId, message, s.book_id, s.language, s.status),
    env.DB.prepare(`UPDATE requests SET status = ?3 WHERE book_id = ?1 AND language = ?2`).bind(s.book_id, s.language, s.status),
  ]);
}

const BATCH = 15; // people per step, so that a step stays under 50 outside calls
const PER_PERSON = 3;

/** Sends one batch of phone notifications. Returns whether more are waiting. */
export async function pushWaiting(env: Env, storyId: string): Promise<boolean> {
  const keys = pushKeys(env);
  if (!keys) return false;
  const { results } = await env.DB.prepare(`SELECT n.id, n.user_id, n.message, s.book_id, s.language, s.status FROM notifications n JOIN stories s ON s.id = n.story_id
    WHERE n.story_id = ? AND n.pushed_at IS NULL LIMIT ${BATCH}`).bind(storyId).all<{ id: string; user_id: string; message: string; book_id: string; language: string; status: string }>();
  // Marked first: missing one message after a crash is better than sending it again and again.
  if (results.length) await env.DB.batch(results.map(n => env.DB.prepare("UPDATE notifications SET pushed_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?").bind(n.id)));
  for (const n of results) {
    const devices = await env.DB.prepare(`SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ? ORDER BY created_at DESC LIMIT ${PER_PERSON}`).bind(n.user_id).all<Subscription>();
    const url = n.status === "ready" ? `/listen/${n.book_id}/${n.language}` : "/requests";
    for (const d of devices.results) {
      const result = await push(d, JSON.stringify({ body: n.message, url, tag: storyId }), keys).catch(() => "failed" as const);
      if (result === "gone") await env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").bind(d.endpoint).run();
      if (result === "failed") console.warn(JSON.stringify({ storyId, push: "failed" }));
    }
  }
  return results.length === BATCH;
}

export function parseSubscription(body: unknown): Subscription | null {
  const { endpoint, keys } = (body ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof endpoint !== "string" || endpoint.length > 1_000 || !isPushService(endpoint)) return null;
  if (typeof keys?.p256dh !== "string" || !/^[\w-]{87}=?$/.test(keys.p256dh) || typeof keys.auth !== "string" || !/^[\w-]{22}={0,2}$/.test(keys.auth)) return null;
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth };
}
export const saveSubscription = (db: D1Database, user: string, s: Subscription) =>
  db.prepare("INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (endpoint) DO UPDATE SET user_id = ?2, p256dh = ?3, auth = ?4")
    .bind(s.endpoint, user, s.p256dh, s.auth).run();

export async function listNotifications(db: D1Database, user: string): Promise<{ unread: number; items: Note[] }> {
  const [items, unread] = await db.batch([
    db.prepare(`SELECT n.id, n.message, n.created_at AS at, n.read_at IS NOT NULL AS read, s.book_id AS bookId, s.language, s.status = 'ready' AS ready
      FROM notifications n JOIN stories s ON s.id = n.story_id WHERE n.user_id = ? ORDER BY n.created_at DESC, n.rowid DESC LIMIT 20`).bind(user),
    db.prepare("SELECT count(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL").bind(user),
  ]);
  return {
    unread: (unread!.results[0] as { n: number }).n,
    items: (items!.results as (Omit<Note, "read" | "ready"> & { read: number; ready: number })[]).map(i => ({ ...i, read: !!i.read, ready: !!i.ready })),
  };
}
/** All of a person's news, or only what concerns one story. */
export const markRead = (db: D1Database, user: string, storyId: string | null) =>
  db.prepare("UPDATE notifications SET read_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE user_id = ?1 AND read_at IS NULL AND (?2 IS NULL OR story_id = ?2)").bind(user, storyId).run();
