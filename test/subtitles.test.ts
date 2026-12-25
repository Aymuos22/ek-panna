import { describe, expect, it } from "vitest";
import { LONGEST, shorten } from "../src/app/subtitles.ts";

const line = (text: string) => ({ text, startMs: 1_000, endMs: 11_000 });

describe("long subtitles", () => {
  it("leaves a short line alone", () => { const l = line("होरी की बड़ी लालसा थी।"); expect(shorten(l)).toEqual([l]); });
  it("keeps every word in order, and no part is too long", () => {
    for (const words of [30, 60, 150]) {
      const text = Array.from({ length: words }, (_, i) => `शब्द${i}`).join(" "), parts = shorten(line(text));
      expect(parts.map(p => p.text).join(" ")).toBe(text);
      expect(Math.max(...parts.map(p => p.text.length))).toBeLessThanOrEqual(LONGEST);
    }
  });
  it("fills the time of the whole line without gaps", () => {
    const parts = shorten(line("word ".repeat(60).trim()));
    expect(parts[0]!.startMs).toBe(1_000);
    expect(parts.at(-1)!.endMs).toBe(11_000);
    parts.slice(1).forEach((p, i) => expect(p.startMs).toBe(parts[i]!.endMs));
  });
  it("cuts after a comma near the middle", () => {
    const first = `${"a".repeat(9)} `.repeat(6) + "pause,";
    expect(shorten(line(`${first} ${"b ".repeat(32)}end`))[0]!.text).toBe(first);
  });
  it("doesn't break a word that never ends", () => expect(shorten(line("x".repeat(300))).map(p => p.text)).toEqual(["x".repeat(300)]));
});
