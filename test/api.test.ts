import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/worker/index.ts";
import { runSeed } from "./setup.ts";

const get = async (path: string, bindings: Partial<Env> = {}) => {
  const r = await app.request(path, {}, { ...env, ...bindings });
  return { status: r.status, body: (await r.json()) as any };
};

describe("API", () => {
  beforeEach(async () => { await env.DB.exec("DELETE FROM stories"); await env.DB.exec("DELETE FROM books"); });

  it("reads a book from D1", async () => {
    await runSeed();
    const { status, body } = await get("/api/books/godaan");
    expect(status).toBe(200);
    expect(body.book).toMatchObject({
      title: "Godaan", titleNative: "गोदान", genre: { id: "social-novel", name: "Social novels" }, originalLanguage: "hi-IN",
      author: { name: "Premchand", deathYear: 1936 },
    });
  });
  it("lists books, and an empty library is not an error", async () => {
    expect(await get("/api/books")).toEqual({ status: 200, body: { books: [], genres: [], languages: [] } });
    await runSeed();
    expect((await get("/api/books")).body.books.map((b: any) => b.id)).toContain("godaan");
  });
  it("returns JSON 404s for unknown books and endpoints", async () => {
    for (const path of ["/api/books/nope", "/api/nope"]) {
      const { status, body } = await get(path);
      expect(status).toBe(404);
      expect(body.error.code).toBe("not_found");
    }
  });
  it("only serves generated media, and says when a story is not ready", async () => {
    await env.FILES.put("secret", "x");
    for (const path of ["/api/files/secret", "/api/files/media/..%2Fsecret", `/api/files/media/${"0".repeat(64)}`, "/api/stories/godaan/hi-IN"])
      expect((await get(path)).status, path).toBe(404);
    const key = "a".repeat(64);
    await env.FILES.put(`media/${key}`, "<svg/>", { httpMetadata: { contentType: "image/svg+xml" } });
    const r = await app.request(`/api/files/media/${key}`, {}, env);
    expect([r.status, r.headers.get("content-type"), await r.text()]).toEqual([200, "image/svg+xml", "<svg/>"]);
    expect(r.headers.get("content-security-policy")).toContain("default-src 'none'");
  });
  it("shows the cost before generating anything", async () => {
    await runSeed();
    const r = await app.request("/api/admin/stories/godaan/hi-IN", { method: "POST" }, env);
    expect(await r.json()).toMatchObject({ providerMode: "mock", estimate: { inr: expect.any(Number), neurons: expect.any(Number) } });
    expect(await env.DB.prepare("SELECT count(*) AS n FROM stories").first("n")).toBe(0);
  });
  it("reports health, and fails for a provider mode that does not exist yet", async () => {
    expect(await get("/api/health")).toEqual({ status: 200, body: { ok: true, providerMode: "mock" } });
    const live = await get("/api/health", { PROVIDER_MODE: "live" as any });
    expect(live.status).toBe(500);
    expect(live.body.error.message).not.toContain("PROVIDER_MODE"); // no internals leak
  });
});
