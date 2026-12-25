import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/worker/index.ts";
import { runSeed } from "./setup.ts";

const get = async (path: string, bindings: Partial<Env> = {}) => {
  const r = await app.request(path, {}, { ...env, ...bindings });
  return { status: r.status, body: (await r.json()) as any };
};

describe("API", () => {
  beforeEach(async () => { await env.DB.exec("DELETE FROM books"); });

  it("reads a book from D1", async () => {
    await runSeed();
    const { status, body } = await get("/api/books/godaan");
    expect(status).toBe(200);
    expect(body.book).toMatchObject({
      title: "Godaan", titleNative: "गोदान", genre: "Social realism", originalLanguage: "hi-IN",
      author: { name: "Premchand", deathYear: 1936 },
    });
  });
  it("lists books, and an empty library is not an error", async () => {
    expect(await get("/api/books")).toEqual({ status: 200, body: { books: [] } });
    await runSeed();
    expect((await get("/api/books")).body.books.map((b: any) => b.id)).toEqual(["godaan"]);
  });
  it("returns JSON 404s for unknown books and endpoints", async () => {
    for (const path of ["/api/books/nope", "/api/nope"]) {
      const { status, body } = await get(path);
      expect(status).toBe(404);
      expect(body.error.code).toBe("not_found");
    }
  });
  it("reports health, and fails for a provider mode that does not exist yet", async () => {
    expect(await get("/api/health")).toEqual({ status: 200, body: { ok: true, providerMode: "mock" } });
    const live = await get("/api/health", { PROVIDER_MODE: "live" as any });
    expect(live.status).toBe(500);
    expect(live.body.error.message).not.toContain("PROVIDER_MODE"); // no internals leak
  });
});
