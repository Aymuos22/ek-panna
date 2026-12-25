import { Fatal } from "./pipeline/errors.ts";
import { assertComplete, decode, extractText, letters, removeByClass } from "./pipeline/text.ts";

/** Where each book's own text lives. Every address is written here by hand, never by a model. */
type Wikisource = { kind: "wikisource"; host: string; pages: string[] };
/** Kept in public/texts: Project Gutenberg allows no automated downloads. */
type Stored = { kind: "stored"; chapters: number };
export type Source = Wikisource | Stored;

const digits = (n: number, zero: string) => String(n).replace(/\d/g, d => String.fromCodePoint(zero.codePointAt(0)! + Number(d)));
const count = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
// Spellings as used in the 1883 Anandamath; Devdas spells the 14th differently.
const ORDINALS = ["প্রথম", "দ্বিতীয়", "তৃতীয়", "চতুর্থ", "পঞ্চম", "ষষ্ঠ", "সপ্তম", "অষ্টম", "নবম", "দশম", "একাদশ", "দ্বাদশ", "ত্রয়োদশ", "চতুর্দ্দশ", "পঞ্চদশ", "ষোড়শ", "সপ্তদশ", "অষ্টাদশ", "ঊনবিংশ", "বিংশ", "একবিংশ", "দ্বাবিংশ", "ত্রয়োবিংশ", "চতুর্ব্বিংশ", "পঞ্চবিংশ"];
const parts = (n: number) => ORDINALS.slice(0, n).map(o => `${o} পরিচ্ছেদ`);

export const SOURCES: Record<string, Source> = {
  godaan: { kind: "wikisource", host: "hi.wikisource.org", pages: count(36).map(n => `प्रेमचंद रचनावली ६/गोदान-${digits(n, "०")}`) },
  gora: { kind: "wikisource", host: "bn.wikisource.org", pages: [...count(76).map(n => digits(n, "০")), "পরিশিষ্ট"].map(p => `গোরা (রবীন্দ্রনাথ ঠাকুর)/${p}`) },
  devdas: { kind: "wikisource", host: "bn.wikisource.org", pages: parts(16).map(p => `দেবদাস (শরৎচন্দ্র চট্টোপাধ্যায়)/${p.replace("চতুর্দ্দশ", "চতুর্দশ")}`) },
  anandamath: { kind: "wikisource", host: "bn.wikisource.org", pages: ["উপক্রমণিকা", ...parts(25).map(p => `প্রথম খণ্ড/${p}`), ...parts(20).map(p => `দ্বিতীয় খণ্ড/${p}`)].map(p => `আনন্দমঠ (১৮৮৩)/${p}`) },
  "pride-and-prejudice": { kind: "stored", chapters: 61 },
};

/** A chapter under the name its own source gives it. */
export type Chapter = { label: string; url: string };
/** Every address is built from the stored source. A stored book has one page for all of its chapters. */
export const chaptersOf = (source: Source, bookUrl: string): Chapter[] => source.kind === "stored"
  ? count(source.chapters).map(n => ({ label: `Chapter ${n}`, url: bookUrl }))
  : source.pages.map(page => {
      if (!/^[a-z-]+\.wikisource\.org$/.test(source.host)) throw new Fatal(`${source.host} is not Wikisource`);
      return { label: page.split("/").slice(1).join(", ") || page, url: `https://${source.host}/wiki/${encodeURIComponent(page.replaceAll(" ", "_")).replaceAll("%2F", "/")}` };
    });

/** Plain text of a Wikisource page without the navigation header, its lowest proofreading grade (4 is best), and the scanned pages it was typed from. */
export function cleanWikisource(html: string): { text: string; quality: number | null; scans: string[] } {
  const body = removeByClass(html, "ws-noexport");
  if (letters(extractText(html)) - letters(extractText(body)) > 1_000) throw new Fatal("Header removal took out too much text");
  const text = extractText(body);
  assertComplete(body, text);
  // Grade 0 marks a page with nothing on it.
  const pages = [...html.matchAll(/<[^>]*data-page-quality="([1-4])"[^>]*>/g)].map(([tag, grade]) => ({ grade: Number(grade), name: /data-page-name="([^"]+)"/.exec(tag!)?.[1] }));
  return { text, quality: pages.length ? Math.min(...pages.map(p => p.grade)) : null, scans: [...new Set(pages.flatMap(p => (p.name ? [decode(p.name)] : [])))] };
}
