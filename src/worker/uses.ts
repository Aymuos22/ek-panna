type Limits = { mine: number; all: number };

/** Counts a use in one atomic statement, so nobody passes a limit by asking twice at once. own: whether it was the person's limit or everyone's. */
export async function claimUse(db: D1Database, table: "voice_uses" | "chat_uses", kind: string, user: string, { mine, all }: Limits): Promise<{ id: string } | { own: boolean }> {
  const id = crypto.randomUUID(), today = `FROM ${table} WHERE kind = ?3 AND created_at >= date('now')`;
  const [, made, count] = await db.batch<{ id?: string; n?: number }>([
    db.prepare(`DELETE FROM ${table} WHERE created_at < date('now','-1 day')`),
    db.prepare(`INSERT INTO ${table} (id, user_id, kind) SELECT ?1, ?2, ?3 WHERE (SELECT count(*) ${today} AND user_id = ?2) < ?4 AND (SELECT count(*) ${today}) < ?5 RETURNING id`).bind(id, user, kind, mine, all),
    db.prepare(`SELECT count(*) AS n FROM ${table} WHERE kind = ? AND user_id = ? AND created_at >= date('now')`).bind(kind, user),
  ]);
  return made!.results.length ? { id } : { own: count!.results[0]!.n! >= mine };
}
export const freeUse = (db: D1Database, table: "voice_uses" | "chat_uses", id: string) => db.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id).run();
