import { squash } from "./pipeline/text.ts";

/** Finds which quotes are in the book word for word, ignoring line breaks. The database searches, because a whole novel is too much for a Worker. */
export async function findQuotes(db: D1Database, storyId: string, quotes: string[]): Promise<Set<string>> {
  const wanted = new Map(quotes.map(q => [q, squash(q)] as const).filter(([, s]) => s.length >= 8));
  if (!wanted.size) return new Set();
  const { results } = await db.prepare(`SELECT q.value AS quote FROM json_each(?2) q
    WHERE EXISTS (SELECT 1 FROM passages WHERE story_id = ?1 AND instr(replace(text, char(10), ' '), q.value))`).bind(storyId, JSON.stringify([...new Set(wanted.values())])).all<{ quote: string }>();
  const found = new Set(results.map(r => r.quote));
  return new Set([...wanted].filter(([, s]) => found.has(s)).map(([q]) => q));
}
