import type { AdminReport, Feedback } from "../shared/api.ts";
import { LIMITS } from "./config.ts";
import { TARGETS, type Target } from "../shared/links.ts";
import { COMMENT_LIMIT } from "../shared/voice.ts";

const WANTS = ["yes", "maybe", "no"] as const;

/** Returns the cleaned feedback, or what is wrong with it. */
export function parseFeedback(body: unknown): Feedback | string {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Send your feedback as an object.";
  const { stars = null, wantsToRead = null, comment = null } = body as Record<string, unknown>;
  if (stars !== null && !(Number.isInteger(stars) && (stars as number) >= 1 && (stars as number) <= 5)) return "Stars must be a whole number from 1 to 5.";
  if (wantsToRead !== null && !WANTS.includes(wantsToRead as "yes")) return "Choose yes, maybe or no.";
  if (comment !== null && typeof comment !== "string") return "The comment must be text.";
  const text = (comment as string | null)?.trim() || null;
  if (text && text.length > COMMENT_LIMIT) return `Keep the comment under ${COMMENT_LIMIT} characters.`;
  if (stars === null && wantsToRead === null && !text) return "Choose at least one answer.";
  return { stars: stars as number | null, wantsToRead: wantsToRead as Feedback["wantsToRead"], comment: text };
}

export const readFeedback = (db: D1Database, user: string, storyId: string) =>
  db.prepare("SELECT stars, wants_to_read AS wantsToRead, comment FROM feedback WHERE user_id = ? AND story_id = ?").bind(user, storyId).first<Feedback>();

/** One entry per person per story: sending again replaces it. */
export async function saveFeedback(db: D1Database, user: string, storyId: string, f: Feedback) {
  await db.prepare(`INSERT INTO feedback (user_id, story_id, stars, wants_to_read, comment) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (user_id, story_id) DO UPDATE SET stars = excluded.stars, wants_to_read = excluded.wants_to_read, comment = excluded.comment,
        updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')`).bind(user, storyId, f.stars, f.wantsToRead, f.comment).run();
}

export const isTarget = (x: unknown): x is Target => TARGETS.includes(x as Target);
export const saveClick = (db: D1Database, user: string, bookId: string, language: string, target: Target) =>
  db.prepare(`INSERT INTO link_clicks (book_id, user_id, language, target) SELECT ?1, ?2, ?3, ?4
    WHERE (SELECT count(*) FROM link_clicks WHERE user_id = ?2 AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 day')) < ${LIMITS.clicksPerDay}`).bind(bookId, user, language, target).run();

export async function report(db: D1Database): Promise<AdminReport> {
  const [rows, comments] = await db.batch([
    db.prepare(`WITH f AS (
        SELECT s.book_id, s.language, count(*) AS answers, avg(stars) AS stars, count(stars) AS rated,
          sum(wants_to_read = 'yes') AS yes, sum(wants_to_read = 'maybe') AS maybe, sum(wants_to_read = 'no') AS no
        FROM feedback JOIN stories s ON s.id = story_id GROUP BY 1, 2),
      c AS (
        SELECT book_id, language, sum(target = 'amazon') AS amazon, sum(target = 'flipkart') AS flipkart, sum(target = 'free') AS free
        FROM link_clicks GROUP BY 1, 2),
      k AS (SELECT book_id, language FROM f UNION SELECT book_id, language FROM c)
      SELECT b.title AS book, k.language, coalesce(answers, 0) AS answers, coalesce(rated, 0) AS rated, stars,
        coalesce(yes, 0) AS yes, coalesce(maybe, 0) AS maybe, coalesce(no, 0) AS no,
        coalesce(amazon, 0) AS amazon, coalesce(flipkart, 0) AS flipkart, coalesce(free, 0) AS free
      FROM k JOIN books b ON b.id = k.book_id LEFT JOIN f USING (book_id, language) LEFT JOIN c USING (book_id, language)
      ORDER BY b.title, k.language`),
    db.prepare(`SELECT b.title AS book, s.language, f.stars, f.comment, f.updated_at AS at
      FROM feedback f JOIN stories s ON s.id = f.story_id JOIN books b ON b.id = s.book_id
      WHERE f.comment IS NOT NULL ORDER BY f.updated_at DESC LIMIT 50`),
  ]);
  return { rows: rows!.results as AdminReport["rows"], comments: comments!.results as AdminReport["comments"] };
}
