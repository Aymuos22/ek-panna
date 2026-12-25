import { describe, expect, it } from "vitest";
import { AUTHORS } from "../catalog/books.ts";
import { PORTRAITS } from "../src/app/portraits.ts";

describe("portraits on the book page", () => {
  it("shows one for every author with a stored public-domain source, and for nobody else", () => {
    const stored = AUTHORS.filter(a => a.portraitSourceUrl && a.portraitLicense).map(a => [a.id, a.portraitSourceUrl]);
    expect(Object.entries(PORTRAITS).map(([id, p]) => [id, p.source]).sort()).toEqual(stored.sort());
  });
});
