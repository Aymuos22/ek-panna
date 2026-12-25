import type { ManifestScene } from "../shared/api.ts";

type Subtitle = ManifestScene["subtitles"][number];
/** More than this doesn't fit between the picture and the controls of a small phone, in the widest scripts. */
export const LONGEST = 110;

/** Shows a long line in parts, as films do. Cut after a comma or the like if one is near, else between words. Each part gets its share of the time. */
export function shorten(line: Subtitle): Subtitle[] {
  const { text, startMs, endMs } = line;
  if (text.length <= LONGEST) return [line];
  const parts: string[] = [];
  let rest = text;
  while (rest.length > LONGEST) {
    const ideal = rest.length / Math.ceil(rest.length / LONGEST);
    let cut = -1, best = Infinity;
    for (let i = rest.indexOf(" "); i > 0 && i <= LONGEST; i = rest.indexOf(" ", i + 1)) {
      const away = Math.abs(i - ideal) - (/[,;:।.!?–—]["'”’]?$/.test(rest.slice(0, i)) ? 25 : 0);
      if (away < best) { best = away; cut = i; }
    }
    if (cut < 0) break; // one endless word: better too long than broken
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut + 1);
  }
  parts.push(rest);
  const letters = parts.reduce((n, p) => n + p.length, 0);
  let at = 0;
  return parts.map(p => {
    const from = startMs + ((endMs - startMs) * at) / letters;
    at += p.length;
    return { text: p, startMs: Math.round(from), endMs: Math.round(startMs + ((endMs - startMs) * at) / letters) };
  });
}
