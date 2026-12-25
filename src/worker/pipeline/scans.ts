import { findLanguage } from "../../shared/languages.ts";
import { LIMITS } from "../config.ts";
import { Fatal } from "./errors.ts";
import type { Deps } from "./story.ts";
import type { StoredMedia } from "./studio.ts";
import { letters } from "./text.ts";

/** Joins pages, carrying a sentence over from one page to the next. */
export const joinPages = (pages: string[]) =>
  pages.map(p => p.trim()).filter(Boolean).reduce((all, p) => (!all ? p : /[।.!?…"”’']$/.test(all) ? `${all}\n${p}` : `${all} ${p}`), "").normalize("NFC");

/** Nobody has checked this text, so it has to look like a page of the book at least. */
export function checkScanned(pages: string[], sent: number, language: string): string {
  if (pages.length !== sent) throw new Fatal(`${sent} scanned pages were sent, but ${pages.length} came back`);
  const text = joinPages(pages), all = text.match(/\p{L}/gu) ?? [], right = new RegExp(`\\p{Script=${findLanguage(language)!.script}}`, "u");
  if (letters(text) < 200 * sent) throw new Fatal("Too little could be read from the scanned pages");
  if (all.filter(l => right.test(l)).length < all.length * 0.9) throw new Fatal("The scanned pages are not in the book's language");
  return text;
}

/** Reads a chapter from pictures of its pages. Each group of pages becomes a page of its own in the database. */
export async function readScans(story: { language: string }, chapter: string, urls: string[], { files, source, studio, run }: Deps, keep: (page: string, text: string) => Promise<{ passages: number; chars: number }>) {
  const out: { page: string; passages: number; chars: number }[] = [];
  for (let from = 0; from < urls.length; from += LIMITS.scansPerRead) {
    const pictures: StoredMedia[] = [], group = urls.slice(from, from + LIMITS.scansPerRead), page = `${chapter}/${from / LIMITS.scansPerRead + 1}`;
    for (const [i, url] of group.entries()) pictures.push(await run(`scan:${chapter}:${from + i + 1}`, async () => {
      const { data, contentType } = await source.scan(url), name = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(url))), b => b.toString(16).padStart(2, "0")).join("");
      await files.put(`scans/${name}`, data, contentType);
      return { key: `scans/${name}`, contentType };
    }));
    out.push({ page, ...(await run(`read:${page}`, async () => keep(page, await studio.read(pictures, story.language, pages => checkScanned(pages, group.length, story.language))))) });
  }
  return out;
}
