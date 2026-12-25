import { LIMITS, PRICES } from "../config.ts";
import type { ImageRequest, LlmRequest, Providers } from "../providers/types.ts";
import type { FileStore } from "../storage.ts";
import { Paused } from "./errors.ts";

export type StoredMedia = { key: string; contentType: string; durationMs?: number };
type Deps = { db: D1Database; files: FileStore; providers: Providers; mode: string; storyId: string; limits?: Partial<typeof LIMITS> };

async function sha256(value: unknown): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}
const nextUtcMidnight = () => { const d = new Date(); d.setUTCHours(24, 0, 0, 0); return d.toISOString(); };

/** The only way the pipeline reaches a provider: cache first, then quota, then the call. */
export function createStudio({ db, files, providers, mode, storyId, limits }: Deps) {
  const max = { ...LIMITS, ...limits };

  async function cached<T>(operation: string, input: unknown, make: (key: string) => Promise<T>): Promise<T> {
    const key = await sha256([mode, operation, input]);
    const hit = await db.prepare("SELECT value FROM provider_cache WHERE key = ?").bind(key).first<string>("value");
    if (hit !== null) return JSON.parse(hit) as T;
    const value = await make(key);
    await db.prepare("INSERT INTO provider_cache (key, value) VALUES (?, ?) ON CONFLICT DO NOTHING").bind(key, JSON.stringify(value)).run();
    return value;
  }

  /** Books the worst case in one atomic statement, so parallel calls cannot pass a limit together. */
  async function reserve(operation: string, unit: "inr" | "neurons", amount: number) {
    const daily = unit === "neurons";
    const limit = daily ? max.neuronsPerDay : max.inrPerStory;
    const row = await db.prepare(`INSERT INTO usage (provider, operation, unit, amount, story_id)
      SELECT ?1, ?2, ?3, ?4, ?5
      WHERE (SELECT coalesce(sum(amount), 0) FROM usage WHERE provider = ?1 AND unit = ?3
        AND ${daily ? "day = date('now')" : "story_id = ?5"}) + ?4 <= ?6 RETURNING id`)
      .bind(mode, operation, unit, amount, storyId, limit).first<{ id: number }>();
    if (!row) {
      throw daily
        ? new Paused("Daily image quota used up", nextUtcMidnight())
        : new Paused(`Story budget of ₹${limit} would be exceeded`, null);
    }
    return { settle: (real: number) => db.prepare("UPDATE usage SET amount = ? WHERE id = ?").bind(real, row.id).run() };
  }

  const store = async (key: string, media: { data: Uint8Array; contentType: string }) => {
    await files.put(`media/${key}`, media.data, media.contentType);
    return { key: `media/${key}`, contentType: media.contentType };
  };

  return {
    llm: (request: LlmRequest) => cached("llm", request, async () => {
      const held = await reserve(`llm ${request.task}`, "inr",
        (request.system.length + request.prompt.length) * PRICES.llmInput + request.maxTokens * PRICES.llmOutput);
      const r = await providers.llm.complete(request);
      await held.settle(r.inputTokens * PRICES.llmInput + r.outputTokens * PRICES.llmOutput);
      return r.text;
    }),
    speak: (text: string, language: string, voice: string) => cached("tts", { text, language, voice }, async (key): Promise<StoredMedia> => {
      await reserve("tts", "inr", text.length * PRICES.ttsChar);
      const audio = await providers.tts.speak(text, language, voice);
      return { ...(await store(key, audio)), durationMs: audio.durationMs };
    }),
    image: (request: ImageRequest) => cached("image", request, async (key): Promise<StoredMedia> => {
      await reserve("image", "neurons", PRICES.neuronsPerImage);
      return store(key, await providers.images.generate(request));
    }),
  };
}
export type Studio = ReturnType<typeof createStudio>;
