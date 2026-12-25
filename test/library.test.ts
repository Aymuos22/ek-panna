import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { BOOKS } from "../catalog/books.ts";
import app from "../src/worker/index.ts";
import { SOURCES, cleanGutenberg, cleanWikisource } from "../src/worker/sources.ts";
import html from "../src/worker/fixtures/godaan-1.html?raw";
import { runSeed } from "./setup.ts";

const find = async (params: Record<string, string>) => {
  const r = await app.request(`/api/books?${new URLSearchParams(params)}`, {}, env);
  return (await r.json() as any);
};
const ids = async (params: Record<string, string>) => (await find(params)).books.map((b: any) => b.id);

describe("library", () => {
  beforeEach(runSeed);
  it("has all five books", async () => expect((await ids({})).sort()).toEqual(BOOKS.map(b => b.id).sort()));
  it.each([
    ["Godaan", "godaan"], ["godan", "godaan"], ["गोदान", "godaan"], ["प्रेमचन्द", "godaan"], ["premchand", "godaan"], ["munshi  PREMCHAND", "godaan"],
    ["গোরা", "gora"], ["tagore gora", "gora"], ["ঠাকুর", "gora"], ["देवदास", "devdas"], ["debdas", "devdas"], ["चट्टोपाध्याय शरतचंद्र", "devdas"],
    ["Bankimchandra Chatterjee", "anandamath"], ["anandmath", "anandamath"], ["prejudice", "pride-and-prejudice"], ["austen", "pride-and-prejudice"],
  ])("finds %s", async (q, id) => expect(await ids({ q })).toEqual([id]));
  it("returns nothing for no match, and treats symbols as text", async () => {
    for (const q of ["zzz", "gora austen"]) expect(await ids({ q }), q).toEqual([]);
    expect(await ids({ q: "%" })).toHaveLength(5); // nothing left to search for
    expect(await ids({ q: "' OR 1=1 --" })).toEqual([]);
  });
  it("combines filters, and keeps every option on offer", async () => {
    expect((await ids({ language: "bn-IN" })).sort()).toEqual(["anandamath", "devdas", "gora"]);
    expect(await ids({ language: "bn-IN", genre: "love-story" })).toEqual(["devdas"]);
    expect(await ids({ genre: "love-story", q: "austen" })).toEqual(["pride-and-prejudice"]);
    const r = await find({ q: "zzz" });
    expect(r.genres).toHaveLength(3);
    expect(r.languages).toEqual(["bn-IN", "en-GB", "hi-IN"]);
  });
});

describe("source cleaning", () => {
  it("has a source for every book", () => expect(Object.keys(SOURCES).sort()).toEqual(BOOKS.map(b => b.id).sort()));
  it("drops the Wikisource header but keeps the chapter", () => {
    const { text, quality } = cleanWikisource(html);
    expect(text.startsWith("गो - दान")).toBe(true); // navigation came before this
    expect(text).not.toMatch(/←|→|153511/);
    expect(text).toContain("होरीराम ने दोनों बैलों को");
    expect(text.trimEnd().endsWith("जब यह कामधेनु उसके द्वार पर बंधेगी।")).toBe(true);
    expect(quality).toBeGreaterThanOrEqual(3);
  });
  it("keeps nested text after a removed header", () => {
    expect(cleanWikisource('<div class="ws-noexport x"><div>nav</div></div><p>Kept <b>text</b></p>').text).toBe("Kept text");
    expect(() => cleanWikisource('<div class="ws-noexport"><p>never closed</p>')).toThrow(/Unclosed/);
  });
  it("cuts Gutenberg's notices, preface and captions, and counts chapters", () => {
    const file = "Licence\n*** START OF THE PROJECT GUTENBERG EBOOK X ***\nPREFACE\n[Illustration:\nChapter I.]\n\nFirst\nline.\n[Illustration: “A” [_Copyright._]]\n\nCHAPTER II.\n\nSecond.\n CHISWICK PRESS\n*** END OF THE PROJECT GUTENBERG EBOOK X ***\nmore";
    expect(cleanGutenberg(file, 2)).toEqual(["First line.", "Second."]);
    expect(() => cleanGutenberg(file, 3)).toThrow(/Expected 3/);
    expect(() => cleanGutenberg("half a file", 2)).toThrow(/not a complete/);
  });
});
