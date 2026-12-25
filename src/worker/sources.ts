import { Fatal } from "./pipeline/errors.ts";
import { assertComplete, extractText, letters, removeByClass } from "./pipeline/text.ts";

/** Where each book's own text lives. Every address is written here by hand, never by a model. */
type Wikisource = { kind: "wikisource"; host: string; pages: string[] };
type Gutenberg = { kind: "gutenberg"; url: string; chapters: number };
export type Source = Wikisource | Gutenberg;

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
  "pride-and-prejudice": { kind: "gutenberg", url: "https://www.gutenberg.org/cache/epub/1342/pg1342.txt", chapters: 61 },
};

/** Plain text of a Wikisource page without the navigation header, and its lowest proofreading grade (4 is best). */
export function cleanWikisource(html: string): { text: string; quality: number | null } {
  const body = removeByClass(html, "ws-noexport");
  if (letters(extractText(html)) - letters(extractText(body)) > 1_000) throw new Fatal("Header removal took out too much text");
  const text = extractText(body);
  assertComplete(body, text);
  const grades = [...html.matchAll(/data-page-quality="(\d)"/g)].map(m => Number(m[1]));
  return { text, quality: grades.length ? Math.min(...grades) : null };
}

/** Chapters of a Gutenberg text, without its notices, preface, picture captions and printer's note. */
export function cleanGutenberg(file: string, chapters: number): string[] {
  const text = file.replace(/\r/g, "");
  const start = text.search(/^\*\*\* START OF THE PROJECT GUTENBERG EBOOK/m), end = text.search(/^\*\*\* END OF THE PROJECT GUTENBERG EBOOK/m);
  if (start < 0 || end < start) throw new Fatal("This is not a complete Project Gutenberg file");
  // The first heading sits inside a picture caption, "Chapter I.]", so split before removing captions.
  const found = text.slice(start, end).split(/^[ \t]*chapter [ivxl]+\.?\]?[ \t]*$/im).slice(1);
  if (found.length !== chapters) throw new Fatal(`Expected ${chapters} chapters, found ${found.length}`);
  return found.map(c => c.replace(/\[Illustration(?:[^[\]]|\[[^[\]]*\])*\]/g, "").replace(/^\s*CHISWICK PRESS[\s\S]*$/m, "")
    .replace(/_([^_]+)_/g, "$1").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{2,}/g, "\u0000").replace(/\n/g, " ").replace(/\u0000/g, "\n").trim());
}
