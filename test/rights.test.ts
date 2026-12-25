import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { AUTHORS, BOOKS, type CatalogAuthor, type CatalogBook } from "../catalog/books.ts";
import { seedStatements } from "../catalog/seed.ts";
import app from "../src/worker/index.ts";
import { type RightsFacts, checkRights } from "../src/worker/rights.ts";
import { runSeed } from "./setup.ts";

const ok: RightsFacts = { originalLanguage: "hi-IN", textLanguage: "hi-IN", authorDeathYear: 1936, publishedYear: 1930 };
const on = (date: string) => new Date(date);
const why = (f: Partial<RightsFacts>, now?: Date) => { const r = checkRights({ ...ok, ...f }, now); return r.allowed ? "allowed" : r.reasons.join(" "); };

describe("rights check", () => {
  it("frees a work 60 years after the calendar year of death, by Indian time", () => {
    const today = on("2026-12-25T12:00:00Z");
    expect(checkRights({ ...ok, authorDeathYear: 1965 }, today)).toEqual({ allowed: true, freeSince: 2026 });
    expect(why({ authorDeathYear: 1966 }, today)).toContain("until the end of 2026");
    expect(why({ authorDeathYear: 1966 }, on("2026-12-31T18:29:59Z"))).toContain("under copyright"); // 23:59:59 in India
    expect(why({ authorDeathYear: 1966 }, on("2026-12-31T18:30:00Z"))).toBe("allowed"); // midnight in India
  });
  it("refuses what it cannot confirm", () => {
    expect(why({ authorDeathYear: null })).toContain("don't know when the author died");
    expect(why({ publishedYear: null })).toContain("don't know when this was first published");
    expect(why({ publishedYear: 1950 })).toContain("after the author's death");
  });
  it("allows only books first written in an Indian language or English", () => {
    expect(why({ originalLanguage: "fr-FR", textLanguage: "fr-FR" })).toContain("first written in");
    for (const l of ["en-GB", "ta-IN", "ur", "od-IN"]) expect(why({ originalLanguage: l, textLanguage: l })).toBe("allowed");
  });
  it("checks the translator too", () => {
    const t = { textLanguage: "en-IN", translator: "Someone" };
    expect(why(t)).toContain("when the translator died");
    expect(why({ ...t, translatorDeathYear: 2001 })).toContain("translator died in 2001");
    expect(why({ textLanguage: "en-IN" })).toContain("when the translator died"); // unnamed translation
    expect(why({ ...t, translatorDeathYear: 1950 }, on("2026-12-25"))).toBe("allowed");
  });
});

const narayan: CatalogAuthor = { id: "narayan", name: "R. K. Narayan", nameNative: null, aliases: "", birthYear: 1906, deathYear: 2001, deathSourceUrl: "https://example.test", narratorGender: "male" };
const swami: CatalogBook = {
  id: "swami", wikidataId: "Q1", authorId: "narayan", genreId: "social-novel", title: "Swami and Friends", titleNative: null, aliases: "", description: "x",
  originalLanguage: "en-IN", publishedYear: 1935, textLanguage: "en-IN", textSourceUrl: "https://example.test", textLicense: "none",
};

describe("an in-copyright book", () => {
  beforeEach(async () => {
    await env.DB.batch(["stories", "books", "authors"].map(t => env.DB.prepare(`DELETE FROM ${t}`)));
    await runSeed();
  });
  it("cannot be added", () => {
    expect(() => seedStatements([...BOOKS, swami], [...AUTHORS, narayan])).toThrow(/Swami and Friends cannot be added.*died in 2001.*end of 2061/);
  });
  it("stays hidden, unplayable and ungenerated even if forced into the database", async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO authors (id, name, birth_year, death_year) VALUES ('narayan', 'R. K. Narayan', 1906, 2001)"),
      env.DB.prepare(`INSERT INTO books (id, author_id, title, original_language, published_year, text_language, text_source_url, text_license)
        VALUES ('swami', 'narayan', 'Swami and Friends', 'en-IN', 1935, 'en-IN', 'x', 'x')`),
      env.DB.prepare("INSERT INTO stories (id, book_id, language, status, manifest_key, duration_ms) VALUES ('swami-en-IN', 'swami', 'en-IN', 'ready', 'manifests/x', 1)"),
    ]);
    await env.FILES.put("manifests/x", "{}");
    const call = async (path: string, method = "GET") => { const r = await app.request(path, { method }, env); return { status: r.status, text: await r.text() }; };
    expect((await call("/api/books?q=swami")).text).not.toContain("Swami");
    expect((await call("/api/books/swami")).status).toBe(404);
    expect((await call("/api/stories/swami/en-IN")).status).toBe(404);
    const generate = await call("/api/admin/stories/swami/en-IN?confirm=yes&rerun=yes", "POST");
    expect(generate).toMatchObject({ status: 422, text: expect.stringContaining("died in 2001") });
    expect(await env.DB.prepare("SELECT count(*) AS n FROM jobs WHERE story_id = 'swami-en-IN'").first("n")).toBe(0);
  });
});
