import { LIMITS, LLM_PRICE_UNTIL, PRICES } from "../config.ts";
import { audioMs, cutAudio } from "../providers/mp3.ts";
import type { ChatPiece, ChatRequest, DecideRequest, DubRequest, ImageRequest, Llm, LlmRequest, Media, PlanRequest, Providers, TranslateRequest, Word } from "../providers/types.ts";
import type { FileStore } from "../storage.ts";
import { encodeBase64 } from "../../shared/base64.ts";
import { pack } from "./search.ts";
import { Fatal, NotCharged, Paused, Rejected } from "./errors.ts";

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
      SELECT ?1, ?2, ?3, ?4, ?5 WHERE ${spent("day = date('now')")} + ?4 <= ?6 AND (?7 IS NULL OR (${spent("story_id = ?5")} + ?4 <= ?7 AND ${spent("true")} + ?4 <= ?8)) AND (?9 IS NULL OR ${spent("operation LIKE '%chat%'")} + ?4 <= ?9) RETURNING id`)
      .bind(mode, operation, unit, amount, storyId, perDay, money ? max.inrPerStory : null, max.inrTotal, money && operation.includes("chat") ? max.chatInrTotal : null).first<{ id: number }>();
    if (!row) {
      // Waiting for tomorrow cannot help a story that has used its own budget, so check that first.
      const used = money && await db.prepare("SELECT coalesce(sum(amount), 0) AS total, coalesce(sum(iif(story_id = ?2, amount, 0)), 0) AS story FROM usage WHERE provider = ?1 AND unit = 'inr'")
        .bind(mode, storyId).first<{ total: number; story: number }>();
      if (used && used.total + amount > max.inrTotal) throw new Paused(`Total limit of ₹${max.inrTotal} reached`, null);
      if (used && used.story + amount > max.inrPerStory) throw new Paused(`Story budget of ₹${max.inrPerStory} would be exceeded`, null);
      if (operation.includes("chat")) {
        const chat = await db.prepare("SELECT coalesce(sum(amount), 0) AS n FROM usage WHERE provider = ? AND unit = 'inr' AND operation LIKE '%chat%'").bind(mode).first<number>("n");
        if (chat! + amount > max.chatInrTotal) throw new Paused(`Limit of ₹${max.chatInrTotal} for talking to authors reached`, null);
      }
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

  const load = async ({ key, contentType }: StoredMedia): Promise<Media> => {
    const file = await files.get(key);
    if (!file) throw new Fatal(`${key} is missing`);
    return { data: new Uint8Array(await new Response(file.body).arrayBuffer()), contentType };
  };
  const checkPrices = () => { if (mode === "live" && new Date().toISOString().slice(0, 10) > LLM_PRICE_UNTIL) throw new Paused("Check the language models' new prices in config.ts first", null); };
  /** check throws on an answer that can't be used. It is paid for but not saved, so trying again asks afresh. */
  const asks = (name: "llm" | "second", llm: Llm, input: number, output: number, keep: typeof cached = cached) => (request: LlmRequest, check?: (text: string) => void) => keep(name, request, async () => {
    checkPrices();
    const held = await reserve(`${name} ${request.task}`, "inr", (request.system.length + request.prompt.length) * input + request.maxTokens * output);
    const { variant: _, ...sent } = request;
    const r = await held.during(llm.complete(sent));
    await held.settle(r.inputTokens * input + r.outputTokens * output);
    if (r.finished === false) throw new Error(`The model's answer was cut off after: ${r.text.trim().slice(-80)}`);
    check?.(r.text);
    return r.text;
  });

  /** For what people write themselves: nothing of it may stay behind in the cache. */
  const unkept: typeof cached = (_operation, _input, make) => make("");
  const judge = (operation: string, keep: typeof cached) => (request: DecideRequest) => keep("decide", request, async () => {
    const held = await reserve(operation, "inr", JSON.stringify(request).length * PRICES.decideInput);
    const { yes, inputTokens } = await held.during(providers.decider.decide(request));
    await held.settle(inputTokens * PRICES.decideInput);
    for (const id of Object.keys(request.questions)) if (typeof yes[id] !== "number") throw new Error(`No answer to the question "${id}"`);
    return yes;
  });
  const embed = async (operation: string, texts: string[], as: "passage" | "question") => {
    const held = await reserve(operation, "inr", texts.reduce((n, t) => n + t.length + 40, 0) * PRICES.embedInput);
    const { vectors, inputTokens } = await held.during(providers.embedder.embed(texts, as));
    await held.settle(inputTokens * PRICES.embedInput);
    return vectors;
  };

  return {
    chat: {
      /** Book passages, kept: a second run pays nothing. Each vector as whole numbers from -127 to 127, all in one string. */
      index: (texts: string[]) => cached("embed", texts, async () => encodeBase64(pack(await embed("chat index", texts, "passage")))),
      find: async (question: string) => (await embed("chat find", [question], "question"))[0]!,
      judge: judge("chat check", unkept),
      sum: asks("llm", providers.llm, PRICES.llmInput, PRICES.llmOutput, unkept),
      /** An answer that breaks off stays booked in full. */
      async reply(request: ChatRequest): Promise<AsyncIterable<string>> {
        checkPrices();
        const chars = request.system.length + request.messages.reduce((n, m) => n + m.content.length + 10, 0);
        const held = await reserve("chat reply", "inr", chars * PRICES.llmInput + request.maxTokens * PRICES.llmOutput);
        const pieces: AsyncIterable<ChatPiece> = await held.during(providers.chatter.reply(request));
        return (async function* () {
          for await (const p of pieces) if ("text" in p) yield p.text; else await held.settle(p.inputTokens * PRICES.llmInput + p.outputTokens * PRICES.llmOutput);
        })();
      },
      /** Kept only where the caller puts it, so that deleting a chat deletes its sound. */
      async speak(text: string, language: string, voice: string) {
        const held = await reserve("chat voice", "inr", text.length * PRICES.ttsChar);
        return held.during(providers.tts.speak(text, language, voice));
      },
    },
    llm: asks("llm", providers.llm, PRICES.llmInput, PRICES.llmOutput),
    second: asks("second", providers.second, PRICES.secondInput, PRICES.secondOutput),
    /** How likely "yes" is for each question. */
    decide: judge("decide", cached),
    /** The words in one part of a recording, timed from the start of the whole. */
    listen: (audio: StoredMedia, text: string, language: string, fromMs: number, toMs: number) => cached("listen", { key: audio.key, language, fromMs, toMs }, async (): Promise<Word[]> => {
      const part = cutAudio(await load(audio), fromMs, toMs);
      const held = await reserve("listen", "inr", Math.ceil((toMs - fromMs) / 1_000) * PRICES.listenSecond);
      const words = await held.during(providers.listener.listen({ audio: part, language, sample: { text, fromMs } }));
      return words.map(w => ({ text: w.text, startMs: w.startMs + fromMs, endMs: w.endMs + fromMs }));
    }),
    /** Reads pictures of pages. The job runs elsewhere, so this throws until it is done, and asking again picks it up. */
    read: (pages: StoredMedia[], language: string, check: (pages: string[]) => string) => cached("read", { pages: pages.map(p => p.key), language }, async key => {
      const job = await cached("read job", { key }, async () => {
        const pictures: Media[] = [];
        for (const p of pages) pictures.push(await load(p));
        const held = await reserve("read", "inr", pages.length * PRICES.scannedPage);
        return held.during(providers.reader.start(pictures, language, key));
      });
      const texts = await providers.reader.result(job);
      if (!texts) throw new NotCharged("The scanned pages are still being read");
      return check(texts);
    }),
    dub: {
      /** A new attempt asks afresh. The same one never pays twice. */
      start: ({ audio, sample, ...request }: Omit<DubRequest, "audio"> & { audio: StoredMedia }, attempt: number) => cached("dub job", { ...request, audio: audio.key, attempt }, async () => {
        const media = await load(audio), held = await reserve(`dub ${request.to}`, "inr", Math.ceil(audioMs(media) / 1_000) * PRICES.dubSecond);
        return held.during(providers.dubber.start({ ...request, audio: media, sample }));
      }),
      /** null: not done yet. */
      async result(job: string, language: string): Promise<{ audio: StoredMedia; srt: string } | null> {
        const done = await providers.dubber.result(job, language);
        if (!done) return null;
        const durationMs = audioMs(done.audio);
        if (durationMs < 1_000) throw new Error("The dub doesn't play as audio");
        return { audio: { ...(await store(await sha256([mode, "dub", job, language]), done.audio)), durationMs }, srt: done.srt };
      },
    },
    /** Not cached: it is someone's own words, and nobody needs them twice. */
    async dictate(audio: Media, operation = "dictate"): Promise<string> {
      const held = await reserve(operation, "inr", 30 * PRICES.dictateSecond);
      const { text, seconds } = await held.during(providers.dictation.write(audio));
      await held.settle(seconds * PRICES.dictateSecond);
      return text;
    },
    /** Booked in full, with a minute for the goodbye: the call itself is between the browser and Sarvam, so its real length isn't seen here. */
    async talk() {
      const held = await reserve("talk", "inr", (LIMITS.talkMinutes + 1) * PRICES.talkMinute);
      return held.during(providers.talker.open());
    },
    plan: {
      /** A new attempt asks afresh. The same one never pays twice. */
      start: (request: PlanRequest, attempt: number) => cached("plan", { request, attempt }, async () => {
        checkPrices();
        if (mode === "live" && PRICES.agentRun === null) throw new Paused("The price of an agent run isn't known yet", null);
        const held = await reserve("plan", "inr", PRICES.agentRun ?? 0);
        return held.during(providers.planner.start(request));
      }),
      result: (job: string) => providers.planner.result(job),
    },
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
