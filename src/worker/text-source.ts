import { type Get, client, wikiGet } from "./lookup.ts";
import { Fatal, Unproofread } from "./pipeline/errors.ts";
import type { TextSource } from "./providers/types.ts";
import { SOURCES, type Source, cleanWikisource } from "./sources.ts";

const SCAN_WIDTH = 1_920; // one of the sizes Wikimedia keeps ready, about 240 dots per inch for a book page

/** Where a book's text is, and how long it is if we know. */
export async function sourceOf(db: D1Database, bookId: string): Promise<{ source: Source; chars: number | null } | null> {
  const row = await db.prepare("SELECT source, text_chars FROM books WHERE id = ?").bind(bookId).first<{ source: string | null; text_chars: number | null }>();
  const source: Source | undefined = SOURCES[bookId] ?? (row?.source ? { kind: "wikisource", ...JSON.parse(row.source) } : undefined);
  return source ? { source, chars: row?.text_chars ?? null } : null;
}

/** Reads the real text of any book we have, for live mode. Free, one page per call. */
export function textSource(db: D1Database, assets: { fetch(url: string): Promise<Response> }, get: Get = wikiGet, fetcher: (url: string, init: RequestInit) => Promise<Response> = (u, i) => fetch(u, i)): TextSource {
  /** Addresses of scanned pages, from Wikisource itself. It lists small pictures, and small print needs large ones. */
  const pictures = async (host: string, names: string[]): Promise<string[]> => {
    const found = new Map<string, string>();
    for (let i = 0; i < names.length; i += 50) {
      const { query } = await get(`https://${host}/w/api.php?${new URLSearchParams({ action: "query", prop: "imageforpage", prppifpprop: "filename|size|fullsize", titles: names.slice(i, i + 50).join("|"), format: "json" })}`);
      for (const p of Object.values(query.pages as Record<string, { title: string; imagesforpage?: { thumbnail?: string } }>)) if (p.imagesforpage?.thumbnail) found.set(p.title, p.imagesforpage.thumbnail);
    }
    if (names.some(n => !found.has(n))) return [];
    return names.map(n => `https:${found.get(n)!.replace(/^https:/, "").split("?")[0]!.replace(/(\/page\d+-)\d+px-/, `$1${SCAN_WIDTH}px-`)}`);
  };
  const find = async (bookId: string) => {
    const found = await sourceOf(db, bookId);
    if (!found) throw new Fatal(`No source text for "${bookId}"`);
    return found;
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
      const { text, quality, scans } = cleanWikisource((await get(url)).parse.text["*"]);
      if (quality === null || quality < 3) throw new Unproofread(`${page} has not been proofread`, scans.length ? await pictures(source.host, scans) : []);
      return text;
    },
    async work(authorId, file) {
      const r = await assets.fetch(`https://assets.local/texts/authors/${authorId}/${file}.txt`);
      if (!r.ok || r.headers.get("content-type")?.includes("html")) throw new Fatal(`File ${file} of ${authorId} is not stored`);
      return r.text();
    },
    async scan(url) {
      const { protocol, hostname } = new URL(url);
      if (protocol !== "https:" || !hostname.endsWith(".wikimedia.org")) throw new Fatal("That scan isn't on Wikimedia");
      const r = await fetcher(url, { headers: { "user-agent": client() }, signal: AbortSignal.timeout(30_000) }), contentType = r.headers.get("content-type")?.split(";")[0] ?? "";
      if (!r.ok) throw new (r.status === 404 ? Fatal : Error)(`The scan of a page answered ${r.status}`);
      if (contentType !== "image/jpeg" && contentType !== "image/png") throw new Fatal("The scan of a page isn't a picture");
      return { data: new Uint8Array(await r.arrayBuffer()), contentType };
    },
  };
}
