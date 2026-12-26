import { bare } from "./text.ts";

/** What the model writes behind a sentence: the passages it rests on, the app's own telling of the story (S), or that it is only a guess. */
const MARK = String.raw`\[\s*(?:(?:P?\d+|S)(?:\s*[,;]\s*(?:P?\d+|S))*|guess)\s*\]`;
const MARKS = new RegExp(MARK, "gi");
// A sentence ends at a mark of punctuation with a space behind it. The marks that follow belong to it.
const END = new RegExp(String.raw`(?<!\b(?:Mr|Mrs|Ms|Dr|St))[।॥.!?…]+["”’')]*(?:\s*${MARK})*(?=\s+[^\s\[]|\s*\n)`, "gi");

const openQuote = (s: string) => (s.match(/“/g)?.length ?? 0) > (s.match(/”/g)?.length ?? 0) || (s.match(/"/g)?.length ?? 0) % 2 === 1 || (s.match(/«/g)?.length ?? 0) > (s.match(/»/g)?.length ?? 0);

/** Takes whole sentences off the front of what has been written so far. A quotation of several sentences stays in one piece. */
export function takeSentences(written: string): { whole: string[]; rest: string } {
  const whole: string[] = [];
  let from = 0;
  for (const m of written.matchAll(END)) {
    const to = m.index + m[0].length;
    if (openQuote(written.slice(from, to))) continue;
    whole.push(written.slice(from, to));
    from = to;
  }
  return { whole, rest: written.slice(from) };
}

const quoted = (s: string) => [...s.matchAll(/“([^”]*)(?:”|$)|"([^"]*)(?:"|$)|«([^»]*)(?:»|$)|‘([^’]{12,})’/g)].map(m => m[1] ?? m[2] ?? m[3] ?? m[4] ?? "");
const words = (s: string) => s.match(/[\p{L}\p{M}\p{N}]+/gu)?.length ?? 0;
/** A name or a title in quotation marks claims nothing. */
const isQuote = (q: string) => words(q) > 2 || bare(q).length > 24;

export type Checked = { text: string; passages: number[]; story: boolean; guess: boolean };
/**
 * Decides about one sentence before anyone sees it. null: it must not be shown, because it has a web address,
 * or quotes something that isn't in the passages word for word. In an imagined ending people talk, so there quotation marks mean nothing.
 */
export function checkSentence(sentence: string, passages: string[], imagined: boolean): Checked | null {
  const marks = sentence.match(MARKS) ?? [], text = sentence.replace(MARKS, "").replace(/\s+([।.,!?])/g, "$1").replace(/[*_#]{1,3}(?=\S)|(?<=\S)[*_]{1,3}/g, "").trimEnd();
  if (/https?:|www\.|\b[a-z0-9-]+\.(?:com|org|in|net|io)\b/i.test(text)) return null;
  if (!imagined) {
    const known = passages.map(bare);
    if (quoted(text).some(q => isQuote(q) && !known.some(p => p.includes(bare(q))))) return null;
  }
  const named = [...new Set(marks.flatMap(m => (m.match(/\d+/g) ?? []).map(Number)))].filter(n => n >= 1 && n <= passages.length);
  return { text, passages: named.map(n => n - 1), story: marks.some(m => /\bS\b/i.test(m)), guess: marks.some(m => /guess/i.test(m)) };
}

/** Where the scripts of the app's languages begin. They are laid out alike, so the same letter has the same place in each. */
const BLOCKS: Record<string, number> = { Devanagari: 0x900, Bengali: 0x980, Gurmukhi: 0xa00, Gujarati: 0xa80, Oriya: 0xb00, Tamil: 0xb80, Telugu: 0xc00, Kannada: 0xc80, Malayalam: 0xd00 };
/** A name that slipped in from the book's script, in the reader's. Quotations stay as they are, and so does a word with a letter the other script lacks. */
export function oneScript(text: string, script: string): string {
  const to = BLOCKS[script];
  if (!to) return text;
  return text.replace(/“[^”]*”|"[^"]*"|[\u0900-\u0963\u0966-\u0d7f]+/g, word => {
    if (/^["“]/.test(word)) return word;
    const moved = [...word].map(c => { const at = c.codePointAt(0)!; return String.fromCodePoint(to + (at - 0x900) % 0x80); }).join("").replace(/(?<=.)\u09af(?!\u09bc)/g, "\u09af\u09bc"); // inside a Bengali word this letter has a dot
    return /^[\p{L}\p{M}\p{N}]+$/u.test(moved) ? moved : word;
  });
}
