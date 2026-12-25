import type { Word } from "../providers/types.ts";
import { Fatal } from "./errors.ts";

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export const decode = (s: string) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (all, e: string) =>
  e[0] !== "#" ? (NAMED[e] ?? all) : String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))));
const withoutCode = (html: string) => html.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, "").replace(/<!--[\s\S]*?-->/g, "");

/** Plain text of a book page. Keeps every element's text: the source wraps lines in <dd> as well as <p>. */
export function extractText(html: string): string {
  const text = withoutCode(html)
    .replace(/<br\s*\/?>|<\/(p|dd|dt|li|tr|div|blockquote|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decode(text).normalize("NFC").replace(/[\u200b\u2060\ufeff]/g, "")
    .split("\n").map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
}

/** Removes every element with the class, along with its contents. */
export function removeByClass(html: string, className: string): string {
  const open = new RegExp(`<(\\w+)\\b[^>]*class="[^"]*(?<![\\w-])${className}(?![\\w-])[^"]*"[^>]*>`, "g");
  let out = "", at = 0;
  for (let m = open.exec(html); m; m = open.exec(html)) {
    const tag = new RegExp(`<(/?)${m[1]}\\b[^>]*>`, "g");
    tag.lastIndex = open.lastIndex;
    let depth = 1, end = -1;
    for (let t = tag.exec(html); t; t = tag.exec(html)) {
      depth += t[1] ? -1 : 1;
      if (depth === 0) { end = tag.lastIndex; break; }
    }
    if (end < 0) throw new Fatal(`Unclosed <${m[1]}> in the source page`);
    out += html.slice(at, m.index);
    at = open.lastIndex = end;
  }
  return out + html.slice(at);
}

export const letters = (s: string) => s.match(/[\p{L}\p{N}]/gu)?.length ?? 0;

/** Fails if extraction lost text, by counting letters independently of extractText. */
export function assertComplete(html: string, text: string) {
  const expected = letters(decode(withoutCode(html).replace(/<[^>]+>/g, " ")).normalize("NFC"));
  const kept = letters(text);
  if (expected === 0 || kept < expected * 0.95) throw new Fatal(`Extraction kept ${kept} of ${expected} letters`);
}

export const sentences = (text: string): string[] => text.match(/[^।.!?\n]+[।.!?\n]*\s*|[।.!?\n]+\s*/g) ?? [];

/** Split at sentence ends into pieces of at most max characters. Joined, they equal the input. */
export function chunk(text: string, max: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const s of sentences(text)) {
    for (let i = 0; i < s.length; i += max) {
      const part = s.slice(i, i + max);
      if (cur.length + part.length > max) { out.push(cur); cur = ""; }
      cur += part;
    }
  }
  if (cur) out.push(cur);
  return out;
}

export const squash = (s: string) => s.normalize("NFC").replace(/[\u200b\u2060\ufeff]/g, "").replace(/\s+/g, " ").trim();

/** Letters and digits only. Spaces and marks often change when a line is read aloud. */
export const bare = (s: string) => squash(s).replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/** True only if the quote is in the source word for word, ignoring line breaks. */
export const appearsIn = (source: string, quote: string) => squash(quote).length >= 8 && squash(source).includes(squash(quote));

export type Subtitle = { text: string; startMs: number; endMs: number };

/** Sentence timings estimated from length. */
export function subtitles(narration: string, durationMs: number): Subtitle[] {
  const parts = sentences(narration).map(s => s.trim()).filter(Boolean);
  const total = parts.reduce((n, s) => n + s.length, 0);
  let at = 0;
  return parts.map(text => {
    const startMs = Math.round((at / total) * durationMs);
    at += text.length;
    return { text, startMs, endMs: Math.round((at / total) * durationMs) };
  });
}

/**
 * Sentence timings from what was heard in the recording. The words shown are always ours: the heard ones only say when.
 * null if too little of the text was recognised, and then the estimate is the better guess.
 */
export function heardSubtitles(narration: string, durationMs: number, heard: Word[]): Subtitle[] | null {
  const lines = subtitles(narration, durationMs), starts: number[] = [], told: string[] = [];
  for (const l of lines) { starts.push(told.length); told.push(...l.text.split(/\s+/).map(bare).filter(Boolean)); }
  const words = heard.map(w => ({ ...w, text: bare(w.text) })).filter(w => w.text), n = words.length;
  // The longest run of words that both have, in order.
  const best = Array.from({ length: told.length + 1 }, () => new Uint16Array(n + 1));
  for (let i = told.length - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--)
    best[i]![j] = told[i] === words[j]!.text ? best[i + 1]![j + 1]! + 1 : Math.max(best[i + 1]![j]!, best[i]![j + 1]!);
  if (!told.length || best[0]![0]! < told.length * 0.5) return null;
  const match: (Word | undefined)[] = [];
  for (let i = 0, j = 0; i < told.length; i++) {
    while (j < n && told[i] !== words[j]!.text && best[i]![j + 1]! === best[i]![j]!) j++;
    match.push(j < n && told[i] === words[j]!.text ? words[j++] : undefined);
  }
  /** A word that wasn't recognised lies between its neighbours that were. */
  const startOf = (i: number) => {
    if (match[i]) return match[i]!.startMs;
    const before = match.findLastIndex((m, k) => k < i && m), after = match.findIndex((m, k) => k > i && m);
    const from = match[before]?.endMs ?? 0, to = match[after]?.startMs ?? durationMs, first = before + 1, last = after < 0 ? told.length : after;
    return from + ((to - from) * (i - first)) / (last - first);
  };
  const at = starts.map((s, i) => (i === 0 ? 0 : Math.round(Math.min(durationMs, startOf(Math.min(s, told.length - 1))))));
  for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i]!, at[i - 1]!);
  return lines.map((l, i) => ({ text: l.text, startMs: at[i]!, endMs: at[i + 1] ?? durationMs }));
}
