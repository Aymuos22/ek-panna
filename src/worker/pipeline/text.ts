import { Fatal } from "./errors.ts";

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s: string) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (all, e: string) =>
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

const letters = (s: string) => s.match(/[\p{L}\p{N}]/gu)?.length ?? 0;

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

const squash = (s: string) => s.normalize("NFC").replace(/[\u200b\u2060\ufeff]/g, "").replace(/\s+/g, " ").trim();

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
