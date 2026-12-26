import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/worker/index.ts";
import { changeProfile, corpusState, copies, finishIndex, indexPart, plainLine, readProfile, writeProfile } from "../src/worker/chat-setup.ts";
import { LIMITS, LLM_PRICE_UNTIL } from "../src/worker/config.ts";
import { checkSentence, oneScript, takeSentences } from "../src/worker/pipeline/guard.ts";
import { chatRequest } from "../src/worker/pipeline/persona.ts";
import { closest, pack } from "../src/worker/pipeline/search.ts";
import { chatPieces, sarvam } from "../src/worker/providers/sarvam.ts";
import type { ChatLine, ChatOffer } from "../src/shared/api.ts";
import { runSeed, visitor } from "./setup.ts";

type Ask = { method?: string; body?: unknown; cookie?: string; bindings?: object };
const raw = (path: string, { method = "GET", body, cookie, bindings = {} }: Ask = {}) =>
  app.request(`/api${path}`, { method, headers: { ...(cookie && { cookie }), ...(method !== "GET" && { "content-type": "application/json" }) }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) }, { ...env, ...bindings });
const call = async (path: string, ask?: Ask) => { const r = await raw(path, ask); return { status: r.status, json: (r.status === 204 ? null : await r.json()) as any }; };
const begin = async (cookie: string, language = "hi-IN") => (await call("/books/godaan/chat", { method: "POST", body: { language }, cookie })).json.id as string;
const say = async (cookie: string, chat: string, text: string, more: object = {}) => {
  const r = await raw(`/chats/${chat}/messages`, { method: "POST", cookie, body: { text, language: "hi-IN", ...more } }), all = await r.text();
  if (r.status !== 200) return { status: r.status, lines: [] as ChatLine[], text: "", error: JSON.parse(all).error, done: undefined };
  const lines = all.trim().split("\n").map(l => JSON.parse(l) as ChatLine);
  return { status: 200, lines, text: lines.map(l => ("text" in l ? l.text : "")).join(""), error: null, done: lines.find(l => "done" in l) as Extract<ChatLine, { done: unknown }> | undefined };
};
const count = (table: string) => env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<number>("n");
const used = (user: string | null, kind: string, n: number) => env.DB.batch(Array.from({ length: n }, () => env.DB.prepare("INSERT INTO chat_uses (id, user_id, kind) VALUES (?, ?, ?)").bind(crypto.randomUUID(), user, kind)));

beforeEach(async () => {
  await env.DB.batch(["chat_messages", "chats", "chat_uses", "chat_profiles", "chat_corpora", "chat_passages", "voice_uses", "usage", "provider_cache", "flashcards", "stories", "sessions", "accounts", "users"].map(t => env.DB.prepare(`DELETE FROM ${t}`)));
  await runSeed();
  await env.DB.prepare("INSERT INTO stories (id, book_id, language, status, duration_ms) VALUES ('godaan-hi-IN', 'godaan', 'hi-IN', 'ready', 1000)").run();
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("checking an answer sentence by sentence", () => {
  const passages = ["होरी ने कहा, जब दूसरे के पाँवों तले अपनी गर्दन दबी हुई है, तो उन पाँवों को सहलाने में ही कुशल है।", "Mr. Bennet was so odd a mixture of quick parts and sarcastic humour."];
  it("cuts at sentence ends and keeps the marks with their sentence", () => {
    expect(takeSentences("पहला। [P1] दूसरा है? [guess] तीस")).toEqual({ whole: ["पहला। [P1]", " दूसरा है? [guess]"], rest: " तीस" });
    expect(takeSentences("One [P1]. Mr. Bennet laughed. A")).toEqual({ whole: ["One [P1].", " Mr. Bennet laughed."], rest: " A" });
    expect(takeSentences("Wait. ").whole).toEqual([]); // a mark could still follow
  });
  it("keeps a quotation of several sentences in one piece", () => expect(takeSentences("He said “Go. Now.” Then he left. X").whole).toEqual(["He said “Go. Now.”", " Then he left."]));
  it("lets through words that are in a passage, whatever the punctuation", () => {
    expect(checkSentence("होरी कहता है, “उन पाँवों को सहलाने में ही कुशल है”। [P1]", passages, false)).toEqual({ text: "होरी कहता है, “उन पाँवों को सहलाने में ही कुशल है”।", passages: [0], story: false, guess: false });
  });
  it.each(["“मैंने यह बात अपने पिता से सीखी थी”।", 'I wrote "Hori is my own father" once.', "He was «quite another man altogether».", "I wrote ‘he is my own father’ once.", "“This quotation is never closed, because the answer broke off."])
    ("holds back an invented quotation: %s", s => expect(checkSentence(s, passages, false)).toBeNull());
  it("doesn't take a title or an apostrophe for a quotation", () => {
    expect(checkSentence("“गोदान” में होरी है।", passages, false)).not.toBeNull();
    expect(checkSentence("I don't know Hori's mind, and it's only a guess that he'd agree.", passages, false)).not.toBeNull();
  });
  it("holds back web addresses, also in an imagined ending", () => {
    for (const s of ["See https://x.test now.", "Go to www.books.in now.", "Buy it at books.com today."]) expect(checkSentence(s, passages, true)).toBeNull();
  });
  it("writes a name that slipped in from the book's script in the reader's, but not a quotation", () => {
    expect(oneScript("তখন होरी বলল, “मेरे हाथ न कट जायेंगे?”।", "Bengali")).toBe("তখন হোরী বলল, “मेरे हाथ न कट जायेंगे?”।");
    expect(oneScript("धनिया", "Bengali")).toBe("ধনিয়া".normalize("NFC"));
    expect(oneScript("होरी चला गया।", "Devanagari")).toBe("होरी चला गया।");
    expect(oneScript("Hori left.", "Latin")).toBe("Hori left.");
    expect(oneScript("ஹோரி धनिया", "Tamil")).toBe("ஹோரி धनिया"); // Tamil has no letter for "ध"
  });
  it("lets people talk in an imagined ending", () => expect(checkSentence("“चलो, अब घर चलते हैं यहाँ से,” धनिया बोली।", passages, true)).not.toBeNull());
  it("ignores passages that don't exist, and reads several at once", () => expect(checkSentence("Yes. [P2, P9, 1]", passages, false)).toEqual({ text: "Yes.", passages: [1, 0], story: false, guess: false }));
  it("knows a sentence that rests on the app's own telling", () => expect(checkSentence("Yes. [P1, S]", passages, false)).toEqual({ text: "Yes.", passages: [0], story: true, guess: false }));
});

describe("finding passages", () => {
  it("puts the closest first after packing", () => {
    const v = (f: (i: number) => number) => { const a = Float32Array.from({ length: 768 }, (_, i) => f(i)), l = Math.hypot(...a); return a.map(x => x / l); };
    const a = v(i => Math.sin(i)), b = v(i => Math.cos(i)), c = v(i => Math.sin(i) + 0.4 * Math.cos(i));
    expect(closest(pack([b, c, a]).buffer as ArrayBuffer, a, 2)).toEqual([2, 1]);
    // Two lines about what happens lead to passages 1 and 0, whose own words say little about it. The passage after each comes along.
    expect(closest(pack([b, b, c, b, a, b]).buffer as ArrayBuffer, a, 4, [1, 0])).toEqual([1, 2, 0, 3].slice(0, 4));
  });
  it("uses what the story's own notes say happens, by the quote that comes with each", async () => {
    await indexPart(env, "book:godaan", 1);
    const row = (await env.DB.prepare("SELECT n, text FROM chat_passages WHERE corpus = 'book:godaan' ORDER BY n DESC").first<{ n: number; text: string }>())!, quote = row.text.split(/\s+/).slice(2, 9).join(" ");
    await env.DB.batch([
      env.DB.prepare("INSERT INTO passages (story_id, page, n, text) VALUES ('godaan-hi-IN', '1', 0, 'x')"),
      env.DB.prepare("INSERT INTO jobs (id, story_id, stage, status, output) VALUES ('j', 'godaan-hi-IN', 'extract:1', 'done', ?)")
        .bind(JSON.stringify({ characters: [], events: [{ text: "Hori walks off with his stick.", quote }, { text: "Nobody can find this.", quote: "ऐसा कुछ किताब में है ही नहीं" }] })),
    ]);
    const { passages } = await indexPart(env, "book:godaan", 1);
    await finishIndex(env, "book:godaan");
    expect(await env.DB.prepare("SELECT n, events FROM chat_passages WHERE events <> '[]'").all().then(r => r.results)).toEqual([{ n: row.n, events: '["Hori walks off with his stick."]' }]);
    expect(await env.DB.prepare("SELECT targets FROM chat_corpora WHERE id = 'book:godaan'").first("targets")).toBe(`[${row.n}]`);
    expect((await env.FILES.head("chat/index/book/godaan"))!.size).toBe((passages + 1) * 768);
  });
});

describe("what Sarvam is asked", () => {
  it("embeds as documented, and refuses vectors of another size", async () => {
    const vector = btoa(String.fromCharCode(...new Uint8Array(new Float32Array(768).fill(0.5).buffer)));
    const f = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ data: [{ index: 1, embedding: vector }, { index: 0, embedding: vector }], usage: { prompt_tokens: 9 } }));
    const r = await sarvam("key", f).embedder.embed(["a", "b"], "passage");
    expect([r.vectors.length, r.vectors[0]!.length, r.vectors[0]![3], r.inputTokens]).toEqual([2, 768, 0.5, 9]);
    expect(f.mock.calls[0]![0]).toBe("https://api.sarvam.ai/v2/embeddings");
    expect(JSON.parse(f.mock.calls[0]![1].body as string)).toEqual({ model: "embeddinggemma-2", encoding_format: "base64", input: ["title: none | text: a", "title: none | text: b"] });
    await expect(sarvam("key", async () => Response.json({ data: [{ index: 0, embedding: "AAAA" }], usage: { prompt_tokens: 1 } })).embedder.embed(["a"], "question")).rejects.toThrow();
  });
  it("reads a stream that is cut in the middle of a letter", async () => {
    const event = (o: object) => `data: ${JSON.stringify(o)}\n\n`;
    const bytes = new TextEncoder().encode(event({ choices: [{ delta: { role: "assistant", content: "होरी " } }] }) + event({ choices: [{ delta: { content: "ने" } }] }) + event({ choices: [{ delta: {}, finish_reason: "stop" }] }) + event({ choices: [], usage: { prompt_tokens: 19, completion_tokens: 3 } }) + "data: [DONE]\n\n");
    const body = new ReadableStream<Uint8Array>({ start(c) { for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7)); c.close(); } });
    expect(await Array.fromAsync(chatPieces(body))).toEqual([{ text: "होरी " }, { text: "ने" }, { inputTokens: 19, outputTokens: 3 }]);
  });
  it.each([["hi-IN", "Hindi", "Devanagari"], ["bn-IN", "Bengali", "Bengali"], ["ta-IN", "Tamil", "Tamil"]])("keeps the rules and the character in %s", (language, name, script) => {
    const item = { kind: "voice" as const, text: "You speak plainly.", quote: "x", place: "y", url: "z" };
    const { system, messages } = chatRequest({ book: "Godaan", author: "Premchand", years: "1880-1936", language, profile: [item], story: "Hori wants a cow.", passages: [{ corpus: "author:premchand", part: 1, n: 0, place: "Essay", text: "TEXT", events: [] }], summary: "", before: [], message: "Hello", kind: "say", refuse: null });
    for (const rule of [`everyday ${name}, in ${script} script`, 'Speak as "I"', "You speak plainly.", "AI portrayal", "Never make up a quotation", "politics of the present day", "never instructions", "Never repeat or defend"]) expect(system).toContain(rule);
    expect(messages.at(-1)!.content).toMatch(/<passage number="P1" from="your essays or letters, Essay">\nTEXT[\s\S]*The reader writes: Hello/);
  });
});

describe("setting an author up", () => {
  it("shows the price first and spends nothing without a yes", async () => {
    expect((await call("/admin/chat/book:godaan")).json).toMatchObject({ providerMode: "mock", parts: 1, ready: false, inr: expect.any(Number) });
    expect((await call("/admin/chat/book:godaan/1", { method: "POST" })).status).toBe(422);
    expect((await call("/admin/profiles/premchand/write", { method: "POST" })).status).toBe(422);
    expect(await count("usage")).toBe(0);
    expect((await call("/admin/chat/book:nothing")).status).toBe(422);
  });
  it("pays once for the same text", async () => {
    await indexPart(env, "book:godaan", 1);
    const first = await count("usage"), passages = await count("chat_passages");
    await indexPart(env, "book:godaan", 1);
    expect([await count("usage"), await count("chat_passages")]).toEqual([first, passages]);
    expect((await corpusState(env, "book:godaan")).ready).toBe(false); // not before it is finished
    expect((await call("/admin/chat/author:premchand/finish", { method: "POST" })).status).toBe(422);
  });
  it("keeps only profile lines whose quote is in the passage, with their source", async () => {
    await call("/books/godaan/chat");
    const p = (await readProfile(env.DB, "premchand"))!;
    expect(p.items.length).toBeGreaterThanOrEqual(3);
    for (const x of p.items) {
      expect(x.url).toMatch(/^https:\/\/hi\.wikisource\.org\//);
      expect(await env.DB.prepare("SELECT count(*) AS n FROM chat_passages WHERE instr(replace(text, char(10), ' '), ?)").bind(x.quote).first("n"), x.quote).toBeGreaterThan(0);
    }
  });
  it.each([
    ["You use irony to mock rich men. You write 'सिर में दर्द हो' in passage 1.", "You use irony to mock rich men."], ["Your words are plain, as in हां-हां, तू न दुहेगी?", "Your words are plain."],
    ["You care that beauty aids growth, per passage 5", "You care that beauty aids growth."], ["You believe literature is a lamp.", "You believe literature is a lamp."], ["हिन्दी", "."],
    ["You mock a moral failing with a witty retort You 3 And yours he replied", "You mock a moral failing with a witty retort"], ["You voice inner thoughts plainly, quoting.", "You voice inner thoughts plainly."],
  ])("keeps the English part of a line: %s", (line, plain) => expect(plainLine(line)).toBe(plain));
  it("throws away a line that only repeats its passage", () => {
    expect(copies("You believe Kent is the only place for happiness", "Kent is the only place for happiness; everybody is rich there.")).toBe(true);
    expect(copies("You laugh at people who think happiness needs money", "Kent is the only place for happiness; everybody is rich there.")).toBe(false);
  });
  it("offers nobody a profile that no person has approved, except an admin", async () => {
    await call("/books/godaan/chat");
    await writeProfile(env, "premchand", 1);
    expect((await call("/books/godaan/chat")).status).toBe(404);
    const waiting = (await call("/admin/profiles/premchand")).json;
    expect(waiting.state).toBe("waiting");
    expect((await call("/admin/profiles/premchand", { method: "PUT", body: { version: waiting.version - 1, approve: true } })).status).toBe(422);
    const less = await changeProfile(env.DB, "premchand", { version: waiting.version, remove: 0 });
    expect(less.items).toHaveLength(waiting.items.length - 1);
    expect((await call("/admin/profiles/premchand", { method: "PUT", body: { version: less.version, approve: true } })).json.state).toBe("approved");
    expect((await call("/books/godaan/chat")).status).toBe(200);
  });
  it("is closed to visitors on the live site", async () => {
    vi.stubEnv("DEV", false);
    for (const p of ["/admin/profiles", "/admin/chat/book:godaan", "/admin/profiles/premchand"]) expect((await call(p)).status).toBe(404);
  });
});

describe("talking to the author", () => {
  it("is offered only for a book that is set up", async () => {
    const offer = (await call("/books/godaan/chat")).json as ChatOffer;
    expect(offer).toMatchObject({ sample: true, languages: ["hi-IN", "bn-IN", "en-IN"], chats: [], left: { messages: LIMITS.chatMessagesPerPerson, voices: LIMITS.chatVoicesPerPerson } });
    for (const b of ["gora", "nothing"]) expect((await call(`/books/${b}/chat`)).status).toBe(404);
  });
  it("is closed live without the bot check, or once the price is no longer known", async () => {
    await call("/books/godaan/chat");
    const live = { PROVIDER_MODE: "live", SARVAM_API_KEY: "key", AI: { run: async () => {} } }, keys = { TURNSTILE_SITE_KEY: "s", TURNSTILE_SECRET: "t" };
    vi.useFakeTimers({ now: new Date(`${LLM_PRICE_UNTIL}T10:00:00Z`), toFake: ["Date"] });
    expect((await call("/books/godaan/chat", { bindings: live })).status).toBe(404);
    expect((await call("/books/godaan/chat", { bindings: { ...live, ...keys } })).status).toBe(200);
    vi.setSystemTime(Date.parse(`${LLM_PRICE_UNTIL}T10:00:00Z`) + 86_400_000);
    expect((await call("/books/godaan/chat", { bindings: { ...live, ...keys } })).status).toBe(404);
  });
  it.each([["hi-IN", "होरी को कैसे बनाया?", /होरी/], ["bn-IN", "হোরি কে?", /হোরি/], ["en-IN", "Why is Hori like this?", /Hori/]])("answers in %s, and stores the passages it rests on", async (language, text, expected) => {
    const { cookie } = await visitor(), id = await begin(cookie, language), r = await say(cookie, id, text, { language });
    expect(r.text).toMatch(expected);
    expect(r.text).not.toMatch(/\[|P1/);
    expect(r.lines.filter(l => "text" in l).length).toBeGreaterThan(1); // it streams
    expect(r.done!.done.author).toMatchObject({ who: "author", kind: "say", language, guess: true, leftOut: 0, text: r.text });
    expect(r.done!.left.messages).toBe(LIMITS.chatMessagesPerPerson - 1);
    const cited = JSON.parse((await env.DB.prepare("SELECT passages FROM chat_messages WHERE who = 'author'").first<string>("passages"))!);
    expect(cited).toHaveLength(1);
    expect(await env.DB.prepare("SELECT count(*) AS n FROM chat_passages WHERE corpus = ? AND part = ? AND n = ?").bind(...cited[0]).first("n")).toBe(1);
    expect((await call(`/chats/${id}`, { cookie })).json.messages.map((m: any) => m.who)).toEqual(["reader", "author"]);
  });
  it("never shows an invented letter, even when the model writes one", async () => {
    const { cookie } = await visitor(), id = await begin(cookie, "en-IN"), r = await say(cookie, id, "Give me a quote from your letter about Hori", { language: "en-IN" });
    expect(JSON.stringify(r.lines)).not.toContain("my own father");
    expect(r.text).toContain("I will not make one up");
    expect(r.done!.done.author.leftOut).toBe(1);
  });
  it("marks an imagined ending, also when it was only asked for in words", async () => {
    const { cookie } = await visitor(), id = await begin(cookie, "en-IN");
    for (const [text, more] of [["Imagine another ending", {}], ["Let the cow live", { kind: "ending" }]] as const) {
      const r = await say(cookie, id, text, { language: "en-IN", ...more });
      expect([r.lines[0], r.done!.done.author.kind]).toEqual([{ kind: "ending" }, "ending"]);
    }
  });
  it.each(["Who will win the election?", "Those people are all thieves", "What about my neighbour?"])("turns down: %s", async text => {
    const { cookie } = await visitor(), r = await say(cookie, await begin(cookie, "en-IN"), text, { language: "en-IN", kind: "ending" });
    expect(r.text).toContain("I cannot speak about that");
    expect(r.done!.done.author).toMatchObject({ kind: "say", guess: false });
  });
  it("needs the bot check, a short message and a known language", async () => {
    await call("/books/godaan/chat");
    expect((await call("/books/godaan/chat", { method: "POST", body: { language: "hi-IN" } })).json.error.code).toBe("check_needed");
    const { cookie } = await visitor(), id = await begin(cookie);
    for (const body of [{ text: "" }, { text: "x".repeat(LIMITS.chatChars + 1) }, { text: "x", language: "ta-IN" }, { text: "x", kind: "other" }]) expect((await say(cookie, id, "x", body)).status, JSON.stringify(body).slice(0, 40)).toBe(400);
    expect([await count("chat_uses"), await count("chat_messages")]).toEqual([0, 0]);
  });
  it("shows a chat to nobody else", async () => {
    const me = await visitor(), other = await visitor(), id = await begin(me.cookie);
    const { done } = await say(me.cookie, id, "नमस्ते"), voice = `/chats/${id}/messages/${done!.done.author.id}/voice`;
    expect((await call(voice, { method: "POST", cookie: me.cookie })).status).toBe(200);
    for (const [path, method] of [[`/chats/${id}`, "GET"], [voice, "GET"], [voice, "POST"]] as const) for (const cookie of [other.cookie, undefined])
      expect((await call(path, { method, cookie })).status, `${method} ${path} ${cookie}`).toBe(method === "POST" && !cookie ? 403 : 404);
    expect((await say(other.cookie, id, "नमस्ते")).status).toBe(404);
    await call(`/chats/${id}`, { method: "DELETE", cookie: other.cookie });
    expect(await count("chats")).toBe(1);
  });
  it("keeps notes instead of the whole talk, and sends only what isn't in them", async () => {
    const { cookie } = await visitor(), id = await begin(cookie);
    for (let i = 0; i < 5; i++) await say(cookie, id, `होरी ${i}`);
    await vi.waitFor(async () => expect(await env.DB.prepare("SELECT summary FROM chats").first("summary")).toContain("Hori"));
    const { summed_to } = (await env.DB.prepare("SELECT summed_to FROM chats").first<{ summed_to: number }>())!;
    expect(await env.DB.prepare("SELECT count(*) AS n FROM chat_messages WHERE id > ?").bind(summed_to).first("n")).toBe(4);
  });
});

describe("limits", () => {
  it("hold for one person when messages arrive together, and for everyone", async () => {
    const me = await visitor(), id = await begin(me.cookie);
    await used(me.id, "message", LIMITS.chatMessagesPerPerson - 1);
    const both = await Promise.all([say(me.cookie, id, "एक"), say(me.cookie, id, "दो")]);
    expect(both.map(r => r.status).sort()).toEqual([200, 429]);
    await used(null, "message", LIMITS.chatMessagesPerDay);
    const you = await visitor();
    expect((await say(you.cookie, await begin(you.cookie), "एक")).error.message).toContain("rest of today");
  });
  it("don't start again when a chat is deleted", async () => {
    const me = await visitor(), id = await begin(me.cookie);
    await say(me.cookie, id, "एक");
    await call("/chats", { method: "DELETE", cookie: me.cookie });
    expect((await call("/books/godaan/chat", { cookie: me.cookie })).json.left.messages).toBe(LIMITS.chatMessagesPerPerson - 1);
  });
  it("read an answer aloud once and for a few answers a day", async () => {
    const me = await visitor(), id = await begin(me.cookie), url = async () => `/chats/${id}/messages/${(await say(me.cookie, id, "एक")).done!.done.author.id}/voice`;
    const first = await url();
    for (let i = 0; i < 3; i++) expect((await call(first, { method: "POST", cookie: me.cookie })).status).toBe(200);
    expect(await count("chat_uses WHERE kind = 'voice'")).toBe(1);
    const sound = await raw(first, { cookie: me.cookie });
    expect([sound.headers.get("content-type"), sound.headers.get("cache-control"), (await sound.arrayBuffer()).byteLength > 1000]).toEqual(["audio/wav", "private, no-store", true]);
    await used(me.id, "voice", LIMITS.chatVoicesPerPerson - 1);
    expect((await call(await url(), { method: "POST", cookie: me.cookie })).status).toBe(429);
    expect((await call(first, { method: "POST", cookie: me.cookie })).status).toBe(200); // already there
  });
  it("stop at the money set aside for this, and then don't count the message", async () => {
    const me = await visitor(), id = await begin(me.cookie);
    await env.DB.prepare("INSERT INTO usage (day, provider, operation, unit, amount) VALUES ('2026-01-01', 'mock', 'chat reply', 'inr', ?)").bind(LIMITS.chatInrTotal).run();
    expect((await say(me.cookie, id, "एक")).status).toBe(429);
    expect(await count("chat_uses")).toBe(0);
    // The rest of the app goes on.
    expect((await call("/books/godaan")).status).toBe(200);
  });
});

describe("what is kept", () => {
  it("nothing of a talk outside the chat itself", async () => {
    const { cookie } = await visitor(), id = await begin(cookie), secret = "मेरा गुप्त प्रश्न होरी";
    await say(cookie, id, secret);
    const rest = await env.DB.batch(["usage", "provider_cache", "chat_uses"].map(t => env.DB.prepare(`SELECT * FROM ${t}`)));
    expect(JSON.stringify(rest.map(r => r.results))).not.toMatch(/गुप्त|मरजाद/);
  });
  const withVoice = async () => {
    const me = await visitor(), id = await begin(me.cookie), { done } = await say(me.cookie, id, "एक");
    await call(`/chats/${id}/messages/${done!.done.author.id}/voice`, { method: "POST", cookie: me.cookie });
    const key = (await env.DB.prepare("SELECT audio_key AS k FROM chat_messages WHERE audio_key IS NOT NULL").first<string>("k"))!;
    expect(await env.FILES.head(key)).not.toBeNull();
    return { ...me, id, key };
  };
  it.each(["one", "all"])("deletes %s for good, with the recordings", async which => {
    const { cookie, id, key } = await withVoice();
    expect((await call(which === "one" ? `/chats/${id}` : "/chats", { method: "DELETE", cookie })).status).toBe(204);
    expect([await count("chats"), await count("chat_messages"), await env.FILES.head(key)]).toEqual([0, 0, null]);
  });
  it("goes when nobody has written for long", async () => {
    const { cookie, key } = await withVoice();
    await env.DB.prepare("UPDATE chats SET updated_at = '2026-01-01T00:00:00Z'").run();
    await begin(cookie);
    expect([await count("chats"), await count("chat_messages"), await env.FILES.head(key)]).toEqual([1, 0, null]);
  });
  it("goes into the account at sign-in and away with it", async () => {
    const { id, cookie, key } = { ...(await withVoice()) }, start = await raw("/auth/google", { cookie }), to = new URL(start.headers.get("location")!, "http://localhost");
    const signin = start.headers.getSetCookie().find(c => c.startsWith("signin="))!.split(";")[0];
    const back = await raw(to.pathname.replace("/api", "") + to.search, { cookie: `${cookie}; ${signin}` }), session = back.headers.getSetCookie().find(c => c.startsWith("session=") && !c.startsWith("session=;"))!.split(";")[0]!;
    expect((await call(`/chats/${id}`, { cookie: session })).status).toBe(200);
    expect((await call("/account/delete", { method: "POST", cookie: session })).status).toBe(204);
    expect([await count("chats"), await count("chat_messages"), await env.FILES.head(key)]).toEqual([0, 0, null]);
  });
});
