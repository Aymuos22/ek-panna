// Copied from ../lib.ts (that file uses Node APIs).
export function chunk(text: string, max: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const s of text.match(/[^।.!?\n]+[।.!?\n]*\s*|[।.!?\n]+\s*/g) ?? []) {
    for (let i = 0; i < s.length; i += max) {
      const part = s.slice(i, i + max);
      if (cur.length + part.length > max) { out.push(cur); cur = ""; }
      cur += part;
    }
  }
  if (cur) out.push(cur);
  return out;
}
