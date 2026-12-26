import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { runSeed } from "./setup.ts";

describe("schema", () => {
  it("has every planned table", async () => {
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations' ORDER BY name",
    ).all<{ name: string }>();
    expect(results.map(r => r.name)).toEqual([
      "accounts", "authors", "books", "chat_corpora", "chat_messages", "chat_passages", "chat_profiles", "chat_uses", "chats", "feedback", "flashcards", "genres", "jobs", "link_clicks", "lookups",
      "notifications", "passages", "provider_cache", "push_subscriptions", "reading_plans", "requests", "scenes", "sessions", "sign_in_tries", "stories", "trailers", "usage", "users", "voice_uses",
    ]);
  });
  it("can be seeded twice", async () => {
    await runSeed();
    await runSeed();
    expect(await env.DB.prepare("SELECT count(*) AS n FROM books").first("n")).toBe(5);
  });
  it("rejects bad data", async () => {
    await runSeed();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO stories (id, book_id, language) VALUES ('s', 'godaan', 'hi-IN')"),
      env.DB.prepare("INSERT INTO users (id) VALUES ('u')"),
    ]);
    for (const sql of [
      "INSERT INTO stories (id, book_id, language) VALUES ('s2', 'godaan', 'hi-IN')",
      "INSERT INTO stories (id, book_id, language) VALUES ('s3', 'missing', 'hi-IN')",
      "INSERT INTO feedback (user_id, story_id, stars) VALUES ('u', 's', 6)",
      "INSERT INTO flashcards (id, story_id, position, question, answer, reasoning, attributed_to) VALUES ('f', 's', 1, 'q', 'a', 'r', 'A critic')",
    ]) await expect(env.DB.prepare(sql).run(), sql).rejects.toThrow(/constraint/i);
  });
});
