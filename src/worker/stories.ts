import type { Manifest } from "../shared/api.ts";
import { findBook } from "./books.ts";
import { estimateRun } from "./config.ts";
import { Fatal } from "./pipeline/errors.ts";
import type { StoryContext } from "./pipeline/story.ts";
import { createStudio } from "./pipeline/studio.ts";
import { createProviders } from "./providers/index.ts";
import { KvFileStore } from "./storage.ts";

const providersFor = (env: Env) => createProviders(env.PROVIDER_MODE, Number((env as { MOCK_DELAY_MS?: string }).MOCK_DELAY_MS ?? 0));

export function pipelineDeps(env: Env, storyId: string) {
  const providers = providersFor(env), files = new KvFileStore(env.FILES);
  return { db: env.DB, files, source: providers.source, studio: createStudio({ db: env.DB, files, providers, mode: env.PROVIDER_MODE ?? "mock", storyId }) };
}

export async function storyContext(env: Env, storyId: string): Promise<StoryContext> {
  const r = await env.DB.prepare(`SELECT s.book_id, s.language, b.title, a.name, a.name_native, a.voice
    FROM stories s JOIN books b ON b.id = s.book_id JOIN authors a ON a.id = b.author_id WHERE s.id = ?`)
    .bind(storyId).first<{ book_id: string; language: string; title: string; name: string; name_native: string | null; voice: string | null }>();
  if (!r) throw new Error(`No story ${storyId}`);
  if (!r.voice) throw new Error(`No voice chosen for ${r.name}`);
  return {
    storyId, bookId: r.book_id, language: r.language, bookTitle: r.title, author: r.name, authorNative: r.name_native,
    voice: r.voice, sample: (env.PROVIDER_MODE ?? "mock") === "mock",
  };
}

/** Nothing is estimated, generated or played for a book we may not use. */
async function requireRights(env: Env, bookId: string) {
  const found = await findBook(env.DB, bookId);
  if (!found) throw new Fatal("We don't have that book.");
  if ("rejected" in found) throw new Fatal(found.rejected.join(" "));
}

export async function estimate(env: Env, bookId: string) {
  await requireRights(env, bookId);
  const pages = await providersFor(env).source.pages(bookId);
  return estimateRun(pages.reduce((n, p) => n + p.chars, 0));
}

const STALE = "-3 minutes"; // longer than any retry delay

/** A killed server can leave a run marked "running" that never moves, so recent activity is required too. */
async function isAlive(env: Env, storyId: string, runId: string | null) {
  if (!runId) return false;
  try {
    const { status } = await (await env.STORY.get(runId)).status();
    if (["complete", "errored", "terminated"].includes(status)) return false;
  } catch { return false; } // the instance has expired
  const active = await env.DB.prepare(`SELECT 1 FROM stories s WHERE s.id = ?1 AND (
      s.run_started_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?2)
      OR EXISTS (SELECT 1 FROM jobs WHERE story_id = ?1 AND (updated_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?2)
        OR (status = 'paused' AND resume_after > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?2)))))`).bind(storyId, STALE).first();
  return active !== null;
}

/**
 * Starts or resumes a story. rerun forgets finished units; provider results still come from the cache.
 * takeover replaces a run even if it looks alive. That is safe because finished units are saved.
 */
export async function startStory(env: Env, bookId: string, language: string, { rerun = false, takeover = false } = {}) {
  await requireRights(env, bookId);
  const id = `${bookId}-${language}`;
  await env.DB.prepare("INSERT INTO stories (id, book_id, language) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").bind(id, bookId, language).run();
  const story = await env.DB.prepare("SELECT status, run_id FROM stories WHERE id = ?").bind(id).first<{ status: string; run_id: string | null }>();
  if (!takeover && await isAlive(env, id, story!.run_id)) return { id, state: "running" as const };
  if (story!.status === "ready" && !rerun) return { id, state: "ready" as const };
  if (rerun) await env.DB.prepare("DELETE FROM jobs WHERE story_id = ?").bind(id).run();
  if (story!.run_id) await env.STORY.get(story!.run_id).then(run => run.terminate()).catch(() => {}); // already over
  const runId = crypto.randomUUID();
  await env.DB.prepare("UPDATE stories SET status = 'generating', run_id = ?, run_started_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?").bind(runId, id).run();
  await env.STORY.create({ id: runId, params: { storyId: id } });
  return { id, state: "started" as const };
}

export async function progress(env: Env, id: string) {
  const story = await env.DB.prepare("SELECT status FROM stories WHERE id = ?").bind(id).first<{ status: string }>();
  if (!story) return null;
  const { results: jobs } = await env.DB.prepare("SELECT stage, status, attempts, error, resume_after AS resumeAfter FROM jobs WHERE story_id = ? ORDER BY rowid").bind(id).all();
  const spend = await env.DB.prepare(`SELECT count(*) AS calls, coalesce(sum(iif(unit = 'inr', amount, 0)), 0) AS inr,
    coalesce(sum(iif(unit = 'neurons', amount, 0)), 0) AS neurons FROM usage WHERE story_id = ?`).bind(id).first();
  return { status: story.status, jobs, spend };
}

export async function readManifest(env: Env, bookId: string, language: string): Promise<Manifest | null> {
  const found = await findBook(env.DB, bookId);
  if (!found || "rejected" in found) return null;
  const key = await env.DB.prepare("SELECT manifest_key FROM stories WHERE book_id = ? AND language = ? AND status = 'ready'")
    .bind(bookId, language).first<string>("manifest_key");
  const file = key && (await new KvFileStore(env.FILES).get(key));
  return file ? await new Response(file.body).json<Manifest>() : null;
}
