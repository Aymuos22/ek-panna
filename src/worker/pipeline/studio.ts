import { LIMITS, LLM_PRICE_UNTIL, PRICES } from "../config.ts";
import type { ImageRequest, LlmRequest, Providers, TranslateRequest } from "../providers/types.ts";
import type { FileStore } from "../storage.ts";
import { NotCharged, Paused, Rejected } from "./errors.ts";

export type StoredMedia = { key: string; contentType: string; durationMs?: number };
type Deps = { db: D1Database; files: FileStore; providers: Providers; mode: string; storyId: string | null; limits?: Partial<typeof LIMITS> };

async function sha256(value: unknown): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}
export const nextUtcMidnight = () => { const d = new Date(); d.setUTCHours(24, 0, 0, 0); return d.toISOString(); };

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
    const money = unit === "inr";
    const perDay = money ? max.inrPerDay : max.neuronsPerDay;
    const spent = (where: string) => `(SELECT coalesce(sum(amount), 0) FROM usage WHERE provider = ?1 AND unit = ?3 AND ${where})`;
    const row = await db.prepare(`INSERT INTO usage (provider, operation, unit, amount, story_id)
      SELECT ?1, ?2, ?3, ?4, ?5 WHERE ${spent("day = date('now')")} + ?4 <= ?6 AND (?7 IS NULL OR (${spent("story_id = ?5")} + ?4 <= ?7 AND ${spent("true")} + ?4 <= ?8)) RETURNING id`)
      .bind(mode, operation, unit, amount, storyId, perDay, money ? max.inrPerStory : null, max.inrTotal).first<{ id: number }>();
    if (!row) {
      // Waiting for tomorrow cannot help a story that has used its own budget, so check that first.
      const used = money && await db.prepare("SELECT coalesce(sum(amount), 0) AS total, coalesce(sum(iif(story_id = ?2, amount, 0)), 0) AS story FROM usage WHERE provider = ?1 AND unit = 'inr'")
        .bind(mode, storyId).first<{ total: number; story: number }>();
      if (used && used.total + amount > max.inrTotal) throw new Paused(`Total limit of ₹${max.inrTotal} reached`, null);
      if (used && used.story + amount > max.inrPerStory) throw new Paused(`Story budget of ₹${max.inrPerStory} would be exceeded`, null);
      throw new Paused(money ? `Daily limit of ₹${perDay} reached` : "Daily image quota used up", nextUtcMidnight());
    }
    const settle = (real: number) => db.prepare("UPDATE usage SET amount = ? WHERE id = ?").bind(real, row.id).run();
    return {
      settle,
      /** Frees the money again if the provider turned the call away. After any other failure it stays booked. */
      async during<T>(call: Promise<T>): Promise<T> {
        try { return await call; } catch (e) { if (e instanceof NotCharged || e instanceof Paused) await settle(0); throw e; }
      },
    };
  }

  const store = async (key: string, media: { data: Uint8Array; contentType: string }) => {
    await files.put(`media/${key}`, media.data, media.contentType);
    return { key: `media/${key}`, contentType: media.contentType };
  };

  return {
    /** check throws on an answer that can't be used. It is paid for but not saved, so trying again asks afresh. */
    llm: (request: LlmRequest, check?: (text: string) => void) => cached("llm", request, async () => {
      if (mode === "live" && new Date().toISOString().slice(0, 10) > LLM_PRICE_UNTIL) throw new Paused("Check sarvam-105b's new price in config.ts first", null);
      const held = await reserve(`llm ${request.task}`, "inr",
        (request.system.length + request.prompt.length) * PRICES.llmInput + request.maxTokens * PRICES.llmOutput);
      const { variant: _, ...sent } = request;
      const r = await held.during(providers.llm.complete(sent));
      await held.settle(r.inputTokens * PRICES.llmInput + r.outputTokens * PRICES.llmOutput);
      if (r.finished === false) throw new Error(`The model's answer was cut off after: ${r.text.trim().slice(-80)}`);
      check?.(r.text);
      return r.text;
    }),
    /** An answer that fails its check is paid for but not saved, so trying again asks afresh. */
    translate: (request: TranslateRequest, check: (translated: string) => string[]) => cached("translate", request, async () => {
      const held = await reserve("translate", "inr", request.text.length * PRICES.translateChar);
      const text = (await held.during(providers.translator.translate(request))).trim();
      const problems = check(text);
      if (problems.length) throw new Rejected(problems.join("; "));
      return text;
    }),
    speak: (text: string, language: string, voice: string) => cached("tts", { text, language, voice }, async (key): Promise<StoredMedia> => {
      const held = await reserve("tts", "inr", text.length * PRICES.ttsChar);
      const audio = await held.during(providers.tts.speak(text, language, voice));
      return { ...(await store(key, audio)), durationMs: audio.durationMs };
    }),
    image: (request: ImageRequest) => cached("image", { ...request, references: request.references?.map(r => r.id) }, async (key): Promise<StoredMedia> => {
      const held = await reserve("image", "neurons", PRICES.neuronsPerImage + (request.references?.length ?? 0) * PRICES.neuronsPerReference);
      return store(key, await held.during(providers.images.generate(request)));
    }),
  };
}
export type Studio = ReturnType<typeof createStudio>;
