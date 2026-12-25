import { type Get, wikiGet } from "./lookup.ts";
import { Fatal } from "./pipeline/errors.ts";
import type { TextSource } from "./providers/types.ts";
import { SOURCES, type Source, cleanWikisource } from "./sources.ts";

/** Reads the real text of any book we have, for live mode. Free, one page per call. */
export function textSource(db: D1Database, assets: { fetch(url: string): Promise<Response> }, get: Get = wikiGet): TextSource {
  const find = async (bookId: string) => {
    const row = await db.prepare("SELECT source, text_chars FROM books WHERE id = ?").bind(bookId).first<{ source: string | null; text_chars: number | null }>();
    const source: Source | undefined = SOURCES[bookId] ?? (row?.source ? { kind: "wikisource", ...JSON.parse(row.source) } : undefined);
    if (!source) throw new Fatal(`No source text for "${bookId}"`);
    return { source, chars: row?.text_chars ?? null };
  };
  return {
    async pages(bookId) {
      const { source, chars } = await find(bookId), n = source.kind === "stored" ? source.chapters : source.pages.length;
      // A requested book hasn't been read yet, so assume a long chapter for the estimate.
      return Array.from({ length: n }, (_, i) => ({ id: String(i + 1), chars: chars ? Math.ceil(chars / n) : 20_000 }));
    },
    async text(bookId, pageId) {
      const { source } = await find(bookId);
      if (source.kind === "stored") {
        const r = await assets.fetch(`https://assets.local/texts/${bookId}/${pageId}.txt`);
        if (!r.ok || r.headers.get("content-type")?.includes("html")) throw new Fatal(`Chapter ${pageId} of ${bookId} is not stored`);
        return r.text();
      }
      const page = source.pages[Number(pageId) - 1];
      if (!page) throw new Fatal(`No page ${pageId} in ${bookId}`);
      const url = `https://${source.host}/w/api.php?${new URLSearchParams({ action: "parse", page, prop: "text", format: "json", redirects: "1" })}`;
      const { text, quality } = cleanWikisource((await get(url)).parse.text["*"]);
      if (quality === null || quality < 3) throw new Fatal(`${page} has not been proofread`);
      return text;
    },
  };
}
