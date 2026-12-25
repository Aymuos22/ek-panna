import type { BookRequest, Candidate, RequestStatus } from "../shared/api.ts";
import { findLanguage } from "../shared/languages.ts";
import { findBook } from "./books.ts";
import { LIMITS } from "./config.ts";
import { SAMPLE_LANGUAGES } from "./fixtures/samples.ts";
import { type Facts, type Get, checkBook, remember, searchBooks, wikiGet } from "./lookup.ts";
import { Fatal } from "./pipeline/errors.ts";
import { isSample, progress, startStory, visitorStarts } from "./stories.ts";

export type Outcome = { state: "ready" | "making"; bookId: string; language: string } | { refused: "rights" | "limit" | "unavailable"; reasons: string[] };

export async function findCandidates(env: Env, title: string, author: string, get: Get = wikiGet): Promise<Candidate[]> {
  const key = ["search", title, author].map(s => s.trim().toLowerCase().normalize("NFC")).join("|");
  const found = await remember(env.DB, key, () => searchBooks(get, title.trim(), author.trim()));
  const { results } = await env.DB.prepare("SELECT id, wikidata_id FROM books WHERE requested = 0 OR EXISTS (SELECT 1 FROM stories WHERE book_id = books.id AND status = 'ready')").all<{ id: string; wikidata_id: string }>();
  return found.map(c => ({ ...c, bookId: results.find(b => b.wikidata_id === c.id)?.id ?? null }));
}

/** Adds a book that passed every check. Library readers see it once it has a story. */
async function addBook(db: D1Database, f: Facts): Promise<string> {
  const known = await db.prepare("SELECT id FROM authors WHERE wikidata_id = ?").bind(f.author.id).first<string>("id");
  const slug = f.title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  const authorId = known ?? f.author.id.toLowerCase(), bookId = [slug, f.id.toLowerCase()].filter(Boolean).join("-");
  const url = (page: string) => `https://${f.source.host}/wiki/${encodeURIComponent(page.replaceAll(" ", "_"))}`;
  await db.batch([
    db.prepare(`INSERT INTO authors (id, name, name_native, aliases, birth_year, death_year, death_source_url, narrator_gender, wikidata_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`)
      .bind(authorId, f.author.name, f.author.nameNative, f.author.aliases.join(", "), f.author.birthYear, f.author.deathYear, `https://www.wikidata.org/wiki/${f.author.id}`, f.author.gender, f.author.id),
    db.prepare(`INSERT INTO books (id, author_id, title, title_native, aliases, description, original_language, published_year, text_language, text_source_url, text_license, wikidata_id, requested, source)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?7, ?9, ?10, ?11, 1, ?12) ON CONFLICT DO NOTHING`)
      .bind(bookId, authorId, f.title, f.titleNative, f.aliases.join(", "), f.description, f.language, f.publishedYear, url(f.source.pages[0]!.split("/")[0]!),
        `Public domain in India (${f.author.name} died in ${f.author.deathYear})`, f.id, JSON.stringify(f.source)),
  ]);
  return bookId;
}

/** A book from outside the library. The visitor sends only its Wikidata number; every fact is looked up again here. */
export async function requestBook(env: Env, user: string, id: string, language: string, get: Get = wikiGet): Promise<Outcome> {
  const known = await env.DB.prepare("SELECT id, requested FROM books WHERE wikidata_id = ?").bind(id).first<{ id: string }>();
  if (known) return requestStory(env, user, known.id, language);
  if (!findLanguage(language)) return { refused: "unavailable", reasons: ["We don't offer that language."] };
  // Someone who can't ask anyway doesn't need a lookup.
  if (await env.DB.prepare(NEW_TODAY).bind(user).first<number>("n") as number >= LIMITS.newBooksPerDay) return { refused: "limit", reasons: [ONE_A_DAY] };
  const verdict = await remember(env.DB, `check|${id}`, () => checkBook(get, id));
  if (!verdict.ok) return { refused: "rights", reasons: verdict.reasons };
  const allowed = (await visitorStarts(env))(sampleSlug(verdict.facts), language);
  if (!allowed) return { refused: "unavailable", reasons: [isSample(env) ? "We're allowed to use this book and found its full text. It can't be made in the sample version, though." : CLOSED] };
  return requestStory(env, user, await addBook(env.DB, verdict.facts), language, true);
}
const sampleSlug = (f: Facts) => Object.keys(SAMPLE_LANGUAGES).find(id => id.endsWith(`-${f.id.toLowerCase()}`)) ?? f.id;

const NEW_TODAY = "SELECT count(*) AS n FROM requests WHERE user_id = ?1 AND new_book = 1 AND status != 'failed' AND date(created_at) = date('now')";
const ONE_A_DAY = `You can ask for ${LIMITS.newBooksPerDay} new book a day. Please try again tomorrow.`;
const CLOSED = "We can't start new stories right now. You can still play the finished ones.";

/** Any story a visitor starts, whether for a new book or another language. */
export async function requestStory(env: Env, user: string, bookId: string, language: string, newBook = false): Promise<Outcome> {
  const found = await findBook(env.DB, bookId);
  if (!found) throw new Fatal("We don't have that book.");
  if ("rejected" in found) return { refused: "rights", reasons: found.rejected };
  const ready = await env.DB.prepare("SELECT 1 FROM stories WHERE book_id = ? AND language = ? AND status = 'ready'").bind(bookId, language).first();
  if (!ready && !(await visitorStarts(env))(bookId, language)) return { refused: "unavailable", reasons: [isSample(env) ? "This language isn't available in the sample version." : CLOSED] };
  if (!ready) {
    // Counted and added in one statement, so several requests at once cannot pass a limit together.
    const added = await env.DB.prepare(`INSERT INTO requests (id, user_id, book_id, title, language, new_book)
      SELECT ?2, ?1, ?3, b.title, ?4, ?5 FROM books b WHERE b.id = ?3
        AND (SELECT count(*) FROM requests WHERE user_id = ?1 AND status NOT IN ('ready','failed') AND NOT (book_id = ?3 AND language = ?4)) < ${LIMITS.openRequests}
        AND (?5 = 0 OR (${NEW_TODAY} AND NOT (book_id = ?3 AND language = ?4)) < ${LIMITS.newBooksPerDay})
      ON CONFLICT (user_id, book_id, language) DO UPDATE SET status = 'queued', reason = NULL RETURNING id`)
      .bind(user, crypto.randomUUID(), bookId, language, newBook ? 1 : 0).first();
    if (!added) {
      const today = newBook && (await env.DB.prepare(NEW_TODAY).bind(user).first<number>("n"))! >= LIMITS.newBooksPerDay;
      return { refused: "limit", reasons: [today ? ONE_A_DAY : `You already have ${LIMITS.openRequests} stories being made. Please wait for one to finish.`] };
    }
  }
  const undo = (status: string) => env.DB.prepare("UPDATE requests SET status = ? WHERE user_id = ? AND book_id = ? AND language = ?").bind(status, user, bookId, language).run();
  try {
    const { state } = await startStory(env, bookId, language);
    if (state === "ready" && !ready) await undo("ready"); // it finished in the meantime
    return { state: state === "ready" ? "ready" : "making", bookId, language };
  } catch (e) {
    if (!ready) await undo("failed");
    throw e;
  }
}

const STATUS: Record<string, RequestStatus> = {
  waiting: "queued", reading: "checking", checking: "checking", writing: "writing", cards: "writing", translating: "writing", drawing: "illustrating", recording: "narrating", finishing: "narrating",
};
export async function listRequests(env: Env, user: string): Promise<BookRequest[]> {
  const { results } = await env.DB.prepare(`SELECT r.id, r.book_id AS bookId, b.title, a.name AS author, r.language, r.status, r.created_at AS at
    FROM requests r JOIN books b ON b.id = r.book_id JOIN authors a ON a.id = b.author_id WHERE r.user_id = ? ORDER BY r.created_at DESC, r.rowid DESC LIMIT 20`)
    .bind(user).all<Omit<BookRequest, "percent" | "reason" | "resumesAt">>();
  return Promise.all(results.map(async r => {
    const base = { ...r, percent: null, reason: null, resumesAt: null };
    if (r.status === "ready") return base;
    const p = await progress(env, r.bookId, r.language);
    if (!p) return { ...base, status: "failed" as const };
    if (p.state === "ready") return { ...base, status: "ready" as const };
    if (p.state !== "making") return { ...base, status: "failed" as const, reason: p.reason };
    return { ...base, percent: p.percent, resumesAt: p.resumesAt, status: p.resumesAt ? "delayed" as const : STATUS[p.step]! };
  }));
}
