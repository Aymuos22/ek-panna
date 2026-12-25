import type { Manifest, Progress, Step, StoryLanguage, StoryState } from "../shared/api.ts";
import { LANGUAGES, findLanguage, originalStoryLanguage } from "../shared/languages.ts";
import { findBook } from "./books.ts";
import { LIMITS, estimateRun, estimateTranslation } from "./config.ts";
import { SAMPLE_LANGUAGES } from "./fixtures/samples.ts";
import { notifyRequesters } from "./notify.ts";
import { Fatal } from "./pipeline/errors.ts";
import { partsOf } from "./pipeline/listen.ts";
import type { StoryContext } from "./pipeline/story.ts";
import { createStudio } from "./pipeline/studio.ts";
import { createProviders } from "./providers/index.ts";
import { R2FileStore } from "./storage.ts";
import { type Gender, VOICES } from "./voices.ts";

export const isSample = (env: Env) => (env.PROVIDER_MODE ?? "mock") === "mock";
export const storyId = (bookId: string, language: string) => `${bookId}-${language}`;

export function pipelineDeps(env: Env, storyId: string) {
  const providers = createProviders(env), files = new R2FileStore(env.FILES);
  return { db: env.DB, files, source: providers.source, studio: createStudio({ db: env.DB, files, providers, mode: env.PROVIDER_MODE ?? "mock", storyId }) };
}

export async function storyContext(env: Env, storyId: string): Promise<StoryContext> {
  const r = await env.DB.prepare(`SELECT s.book_id, s.language, s.variant, s.review, b.title, b.original_language, a.name, a.name_native, a.voice, a.narrator_gender
    FROM stories s JOIN books b ON b.id = s.book_id JOIN authors a ON a.id = b.author_id WHERE s.id = ?`)
    .bind(storyId).first<{ book_id: string; language: string; variant: number; review: Review; title: string; original_language: string; name: string; name_native: string | null; voice: string | null; narrator_gender: Gender | null }>();
  if (!r) throw new Error(`No story ${storyId}`);
  const language = findLanguage(r.language), original = originalStoryLanguage(r.original_language);
  if (!language || !r.narrator_gender) throw new Error(`No voice chosen for ${r.name} in ${r.language}`);
  return {
    storyId, bookId: r.book_id, language: r.language, original, bookTitle: r.title, author: r.name, authorNative: r.name_native,
    gender: r.narrator_gender, voice: (r.language === original && r.voice) || VOICES[language.code][r.narrator_gender], sample: isSample(env), variant: r.variant,
    review: !isSample(env) || r.review !== null, approved: r.review === "approved",
  };
}

/** Nothing is estimated, generated or played for a book we may not use. */
async function requireRights(env: Env, bookId: string) {
  const found = await findBook(env.DB, bookId);
  if (!found) throw new Fatal("We don't have that book.");
  if ("rejected" in found) throw new Fatal(found.rejected.join(" "));
  return found.book;
}

/** A translation's estimate includes the original when that has to be made first. */
export async function estimate(env: Env, bookId: string, language: string) {
  const book = await requireRights(env, bookId), original = originalStoryLanguage(book.originalLanguage);
  if (!findLanguage(language)) throw new Fatal("We don't offer that language.");
  if (language !== original && book.stories.some(s => s.language === original)) {
    const chars = await env.DB.prepare("SELECT sum(length(narration) + length(title)) AS n FROM scenes WHERE story_id = ?").bind(storyId(bookId, original)).first<number>("n");
    return estimateTranslation(chars ?? undefined);
  }
  const pages = await createProviders(env).source.pages(bookId);
  const cost = estimateRun(pages.reduce((n, p) => n + p.chars, 0));
  // Until a requested book has been read, nobody knows how much of it needs its scans read. The run stops itself above this.
  if (!isSample(env) && !await env.DB.prepare("SELECT text_chars FROM books WHERE id = ?").bind(bookId).first("text_chars")) cost.inr = Math.max(cost.inr, LIMITS.inrPerStory);
  return language === original ? cost : { inr: Math.round((cost.inr + estimateTranslation().inr) * 100) / 100, neurons: cost.neurons };
}

const STALE = "-3 minutes"; // longer than any retry delay

/** A killed server can leave a run marked "running" that never moves, so recent activity is required too. */
async function isAlive(env: Env, storyId: string, runId: string | null) {
  if (!runId) return false;
  try {
    const { status } = await (await env.STORY.get(runId)).status();
    if (["complete", "errored", "terminated"].includes(status)) return false;
  } catch {
    // Not there: it has expired, or another request claimed the story and is just about to create it.
    return await env.DB.prepare("SELECT 1 FROM stories WHERE id = ? AND run_started_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-20 seconds')").bind(storyId).first() !== null;
  }
  const active = await env.DB.prepare(`SELECT 1 FROM stories s WHERE s.id = ?1 AND (
      s.run_started_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?2)
      OR EXISTS (SELECT 1 FROM jobs WHERE story_id = ?1 AND (updated_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?2)
        OR (status = 'paused' AND resume_after > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?2)))))`).bind(storyId, STALE).first();
  return active !== null;
}

type Review = "wanted" | "waiting" | "approved" | null;
type Row = { status: "pending" | "generating" | "ready" | "failed"; run_id: string | null; review: Review };
const readRow = (env: Env, id: string) => env.DB.prepare("SELECT status, run_id, review FROM stories WHERE id = ?").bind(id).first<Row>();
const setStatus = (env: Env, id: string, status: Row["status"]) => env.DB.prepare("UPDATE stories SET status = ? WHERE id = ?").bind(status, id).run();

/** Carries on in a new run. Only the run that still owns the story may do this, and doing it twice is harmless. */
export async function handOver(env: Env, id: string, from: string) {
  const [base, n = "1"] = from.split("_"), next = `${base}_${Number(n) + 1}`;
  const mine = await env.DB.prepare("UPDATE stories SET run_id = ?1, run_started_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?2 AND run_id IN (?3, ?1) RETURNING id").bind(next, id, from).first();
  if (!mine) return; // another run has taken over
  try { await env.STORY.create({ id: next, params: { storyId: id } }); } catch (e) {
    await env.STORY.get(next).catch(() => { throw e; }); // already there from an earlier try
  }
}

/** The text is written. The run ends here, and approving the text starts a new one. */
export const waitForApproval = (env: Env, id: string, runId: string) =>
  env.DB.prepare("UPDATE stories SET status = 'pending', review = 'waiting' WHERE id = ? AND run_id = ?").bind(id, runId).run();

/** Has the text written again, and everything that follows from it. What was read from the book stays. */
const writeAfresh = (env: Env, id: string) => env.DB.batch([
  env.DB.prepare("UPDATE stories SET variant = variant + 1, draft = NULL, review = NULL WHERE id = ?").bind(id),
  env.DB.prepare("DELETE FROM jobs WHERE story_id = ? AND stage NOT IN ('source') AND stage NOT LIKE 'ingest:%' AND stage NOT LIKE 'extract:%'").bind(id),
]);
/** An approved text is not written again, so what was read from the book would not come back. Reading plans need it. */
const forgetUnits = (env: Env, id: string) => env.DB.prepare(`DELETE FROM jobs WHERE story_id = ?1 AND NOT (stage LIKE 'extract:%' AND EXISTS (SELECT 1 FROM stories WHERE id = ?1 AND review = 'approved'))`).bind(id).run();

/**
 * Starts or resumes a story. Any number of requests at once share one run.
 * A translation whose original isn't finished waits as "pending", and the original's run starts it at the end.
 * rerun forgets finished units; provider results still come from the cache.
 * takeover replaces a run even if it looks alive. That is safe because finished units are saved.
 * review makes a sample story stop for approval too. An approved text is kept unless fresh asks for a new one.
 */
export async function startStory(env: Env, bookId: string, language: string, { rerun = false, takeover = false, fresh = false, review = false } = {}): Promise<{ id: string; state: "ready" | "running" | "waiting" | "review" | "started" }> {
  const book = await requireRights(env, bookId), original = originalStoryLanguage(book.originalLanguage);
  if (!findLanguage(language)) throw new Fatal("We don't offer that language.");
  const id = storyId(bookId, language);
  await env.DB.prepare("INSERT INTO stories (id, book_id, language) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").bind(id, bookId, language).run();
  const story = (await readRow(env, id))!;
  if (story.status === "ready" && !rerun && !fresh) return { id, state: "ready" };
  if (story.review === "waiting" && !fresh) return { id, state: "review" };
  if (!takeover && story.status === "generating" && await isAlive(env, id, story.run_id)) return { id, state: "running" };

  if (language !== original && (await readRow(env, storyId(bookId, original)))?.status !== "ready") {
    // Wait first, then look again: the original may finish in between, and it only starts those already waiting.
    await setStatus(env, id, "pending");
    if (rerun) await forgetUnits(env, id);
    if ((await startStory(env, bookId, original)).state !== "ready") return { id, state: "waiting" };
  }

  // Only the request that still sees the old run may replace it.
  const runId = crypto.randomUUID();
  const claimed = await env.DB.prepare(`UPDATE stories SET status = 'generating', run_id = ?1, run_started_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')
    WHERE id = ?2 AND run_id IS ?3 RETURNING id`).bind(runId, id, story.run_id).first();
  if (!claimed) return { id, state: "running" };
  if (rerun) await forgetUnits(env, id);
  if (fresh) await writeAfresh(env, id);
  if (review) await env.DB.prepare("UPDATE stories SET review = 'wanted' WHERE id = ? AND review IS NULL").bind(id).run();
  if (story.run_id) await env.STORY.get(story.run_id).then(run => run.terminate()).catch(() => {}); // already over
  try {
    await env.STORY.create({ id: runId, params: { storyId: id } });
  } catch (e) {
    await env.DB.prepare("UPDATE stories SET status = 'failed' WHERE id = ? AND run_id = ?").bind(id, runId).run();
    throw e;
  }
  return { id, state: "started" };
}

/** Called when an original is finished or has failed. */
export async function releaseWaiting(env: Env, bookId: string, original: string, ok: boolean) {
  const { results } = await env.DB.prepare("SELECT id, language FROM stories WHERE book_id = ? AND language != ? AND status = 'pending'").bind(bookId, original).all<{ id: string; language: string }>();
  for (const { id, language } of results) {
    if (ok) { await startStory(env, bookId, language); continue; }
    await setStatus(env, id, "failed");
    await notifyRequesters(env, id);
  }
}

/** Everything about a run, for the admin. */
export async function runDetails(env: Env, id: string) {
  const story = await env.DB.prepare("SELECT status, review FROM stories WHERE id = ?").bind(id).first<{ status: string; review: Review }>();
  if (!story) return null;
  const { results: jobs } = await env.DB.prepare("SELECT stage, status, attempts, error, resume_after AS resumeAfter FROM jobs WHERE story_id = ? ORDER BY rowid").bind(id).all();
  const spend = await env.DB.prepare(`SELECT count(*) AS calls, coalesce(sum(iif(unit = 'inr', amount, 0)), 0) AS inr,
    coalesce(sum(iif(unit = 'neurons', amount, 0)), 0) AS neurons FROM usage WHERE story_id = ?`).bind(id).first();
  return { status: story.status, review: story.review, jobs, spend };
}

/**
 * What a visitor may start. The sample version is free but has few stories. Otherwise a new story spends credits, so
 * it needs a working bot check and enough left of the total for one full story.
 */
export async function visitorStarts(env: Env): Promise<(bookId: string, language: string) => boolean> {
  if (isSample(env)) return (bookId, language) => SAMPLE_LANGUAGES[bookId]?.includes(language) ?? false;
  if (!(env as { TURNSTILE_SECRET?: string }).TURNSTILE_SECRET) return () => false;
  const spent = await env.DB.prepare("SELECT coalesce(sum(amount), 0) AS n FROM usage WHERE provider = ? AND unit = 'inr'").bind(env.PROVIDER_MODE).first<number>("n");
  const open = spent! + LIMITS.inrPerStory <= LIMITS.inrTotal;
  return (_, language) => open && findLanguage(language) !== undefined;
}

const stateOf = (status: Row["status"] | undefined, canStart: boolean): StoryState =>
  status === "ready" ? "ready" : status === "generating" || status === "pending" ? "making" : status === "failed" ? "failed" : canStart ? "can-make" : "unavailable";

export async function storyLanguages(env: Env, bookId: string): Promise<StoryLanguage[]> {
  const { results } = await env.DB.prepare("SELECT language, status, duration_ms FROM stories WHERE book_id = ?").bind(bookId).all<{ language: string; status: Row["status"]; duration_ms: number | null }>();
  const canStart = await visitorStarts(env);
  return LANGUAGES.map(({ code }) => {
    const row = results.find(r => r.language === code);
    return { language: code, state: stateOf(row?.status, canStart(bookId, code)), durationMs: row?.status === "ready" ? row.duration_ms : null };
  });
}

const STEPS: [string, Step][] = [
  ["source", "reading"], ["ingest", "reading"], ["scan", "reading"], ["read", "reading"], ["extract", "reading"], ["bible", "writing"], ["plan", "writing"], ["scene", "writing"], ["prism", "writing"], ["second", "writing"], ["teaser", "writing"], ["draft", "writing"],
  ["text", "drawing"], ["image", "drawing"], ["cards", "cards"], ["cardcheck", "cards"], ["master", "translating"], ["translate", "translating"], ["audio", "recording"], ["listen", "recording"], ["manifest", "finishing"],
];
type Job = { stage: string; status: string; resume_after: string | null; n: number | null; told: number | null; fresh: number };

/** Counts finished units against the number expected, which firms up as the book is read and the script is written. */
function measure(jobs: Job[], translation: boolean): { step: Step; percent: number } {
  const kind = (j: Job) => j.stage.split(":")[0]!;
  const last = (k: string) => jobs.findLast(j => kind(j) === k && j.status === "done")?.n ?? null;
  const done = jobs.filter(j => j.status === "done").length;
  const scenes = last(translation ? "master" : "plan");
  const told = jobs.findLast(j => kind(j) === (translation ? "master" : "plan"))?.told ?? LIMITS.moments[1]!, compared = 2 * told;
  // Until a recording's length is known, four parts to hear. The teaser has three recordings at most.
  const recorded = jobs.filter(j => kind(j) === "audio" && j.status === "done");
  const heard = recorded.reduce((n, j) => n + partsOf(j.n ?? 0), 0) + 4 * Math.max(0, (last("text") ?? told + 3) - recorded.length);
  let total: number;
  if (translation) total = 5 + 2 * (scenes ?? 20) + compared + heard; // master, title, draft, text, manifest
  else {
    const pages = last("source") ?? 1, chunks = jobs.reduce((n, j) => n + (kind(j) === "ingest" || kind(j) === "read" ? j.n ?? 0 : 0), 0);
    const pairs = (...kinds: string[]) => Math.max(2, jobs.filter(j => kinds.includes(kind(j))).length); // write and check
    total = 1 + pages + Math.max(chunks, pages) + pairs("cards", "cardcheck") + 6 + 3 * (scenes ?? 14) + compared + heard + jobs.filter(j => kind(j) === "scan" || kind(j) === "read").length; // bible, plan, teaser, draft, text, manifest; then text, picture and narration of each scene
  }
  const current = jobs.at(-1);
  const shown = STEPS.find(([k]) => current && kind(current) === k)?.[1] ?? "waiting";
  // A translation has its pictures already and is not written, only carried over.
  const step = !translation ? shown : shown === "writing" ? "translating" : shown === "drawing" ? "recording" : shown;
  return { step, percent: Math.min(99, Math.round((100 * done) / total)) };
}

/** What a visitor sees while a story is made. Internal errors stay out of it. */
export async function progress(env: Env, bookId: string, language: string): Promise<Progress | null> {
  const found = await findBook(env.DB, bookId);
  if (!found || "rejected" in found || !findLanguage(language)) return null;
  const canStart = (await visitorStarts(env))(bookId, language), original = originalStoryLanguage(found.book.originalLanguage);
  const base: Progress = { state: "can-make", original: null, step: "waiting", percent: 0, resumesAt: null, reason: null, canStart };
  const row = await readRow(env, storyId(bookId, language));
  const state = stateOf(row?.status, canStart);
  if (state === "ready") return { ...base, state, percent: 100, step: "finishing" };
  if (state !== "making" && state !== "failed") return { ...base, state };

  const waiting = row!.status === "pending" && language !== original;
  const id = storyId(bookId, waiting ? original : language);
  const active = waiting ? await readRow(env, id) : row;
  const { results: jobs } = await env.DB.prepare(`SELECT stage, status, resume_after, CASE
      WHEN output IS NULL THEN NULL
      WHEN stage = 'source' THEN json_array_length(output)
      WHEN stage LIKE 'ingest:%' OR stage LIKE 'read:%' THEN json_extract(output, '$.passages')
      WHEN stage LIKE 'audio:%' THEN json_extract(output, '$.durationMs')
      WHEN stage = 'plan' THEN json_array_length(output, '$.moments') + 1
      WHEN stage = 'text' THEN json_array_length(output, '$.parts.story') + json_array_length(output, '$.parts.teaser')
      WHEN stage = 'master' THEN json_array_length(output, '$.parts.story') + json_array_length(output, '$.parts.teaser') + json_array_length(output, '$.cards') * 0.5
    END AS n, CASE WHEN output IS NULL THEN NULL WHEN stage = 'plan' THEN json_array_length(output, '$.moments') WHEN stage = 'master' THEN json_array_length(output, '$.parts.story') END AS told, updated_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-30 seconds') AS fresh FROM jobs WHERE story_id = ? ORDER BY rowid`).bind(id).all<Job>();
  const shown = { ...base, original: waiting ? original : null, ...measure(jobs, !waiting && language !== original) };

  if (state === "failed") {
    const stopped = jobs.findLast(j => j.status === "failed" || j.status === "paused");
    const reason = stopped?.stage.startsWith("translate") ? "The translation didn't pass our checks."
      : /^(source|ingest|scan|read)/.test(stopped?.stage ?? "") ? "We can't use its text on Wikisource. It may be missing pages, not yet proofread, or too long."
      : stopped?.status === "paused" ? "It reached its spending limit." : "Something went wrong while making it.";
    return { ...shown, state, reason };
  }
  if (active?.review === "waiting") return { ...shown, state, step: "checking" };
  // The original has just finished and is about to start this translation.
  const handingOver = waiting && active?.status === "ready" && jobs.some(j => j.fresh);
  if (!handingOver && !(await isAlive(env, id, active?.run_id ?? null))) return { ...shown, state: "failed", reason: "It stopped partway. The finished parts are saved." };
  return { ...shown, state, resumesAt: jobs.find(j => j.status === "paused")?.resume_after ?? null };
}

export async function readManifest(env: Env, bookId: string, language: string): Promise<Manifest | null> {
  const found = await findBook(env.DB, bookId);
  if (!found || "rejected" in found) return null;
  const key = await env.DB.prepare("SELECT manifest_key FROM stories WHERE book_id = ? AND language = ? AND status = 'ready'")
    .bind(bookId, language).first<string>("manifest_key");
  const file = key && (await new R2FileStore(env.FILES).get(key));
  return file ? await new Response(file.body).json<Manifest>() : null;
}
