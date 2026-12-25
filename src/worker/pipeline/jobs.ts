import { Paused } from "./errors.ts";

/** Runs one named unit of work, or returns its saved result. */
export type RunUnit = <T>(stage: string, work: () => Promise<T>) => Promise<T>;

export async function unit<T>(db: D1Database, storyId: string, stage: string, work: () => Promise<T>): Promise<T> {
  const saved = await db.prepare("SELECT output FROM jobs WHERE story_id = ? AND stage = ? AND status = 'done'")
    .bind(storyId, stage).first<{ output: string }>();
  if (saved) return JSON.parse(saved.output) as T;

  await db.prepare(`INSERT INTO jobs (id, story_id, stage, status, attempts) VALUES (?1 || '/' || ?2, ?1, ?2, 'running', 1)
    ON CONFLICT (story_id, stage) DO UPDATE SET status = 'running', attempts = attempts + 1, error = NULL, resume_after = NULL,
      updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')`).bind(storyId, stage).run();
  const finish = (status: string, output: string | null, error: string | null, resumeAt: string | null) =>
    db.prepare(`UPDATE jobs SET status = ?, output = ?, error = ?, resume_after = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')
      WHERE story_id = ? AND stage = ?`).bind(status, output, error, resumeAt, storyId, stage).run();
  try {
    const result = await work();
    await finish("done", JSON.stringify(result ?? null), null, null);
    console.log(JSON.stringify({ storyId, stage, status: "done" }));
    return result;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const paused = e instanceof Paused;
    await finish(paused ? "paused" : "failed", null, message, paused ? e.resumeAt : null);
    console.warn(JSON.stringify({ storyId, stage, status: paused ? "paused" : "failed", error: message }));
    throw e;
  }
}
