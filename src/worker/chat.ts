import type { Book, Chat, ChatKind, ChatLine, ChatMessage, ChatOffer, ChatSummary, ChatVoice, ProfileItem } from "../shared/api.ts";
import { LANGUAGES, findLanguage, originalStoryLanguage } from "../shared/languages.ts";
import { authorCorpus, bookCorpus, chatStudio, prepareSample, vectorFile } from "./chat-setup.ts";
import { LIMITS, LLM_PRICE_UNTIL } from "./config.ts";
import { turnstileKeys } from "./human.ts";
import { Fatal, NotCharged, Paused } from "./pipeline/errors.ts";
import { type Checked, checkSentence, oneScript, takeSentences } from "./pipeline/guard.ts";
import { ABOUT_ANSWER, ABOUT_MESSAGE, INVENTS, type Passage, type Refused, type Turn, chatRequest, summaryRequest } from "./pipeline/persona.ts";
import { closest } from "./pipeline/search.ts";
import type { Studio } from "./pipeline/studio.ts";
import { SAMPLE_CHAT_LANGUAGES } from "./providers/mock-chat.ts";
import { R2FileStore } from "./storage.ts";
import { isSample } from "./stories.ts";
import { claimUse, freeUse } from "./uses.ts";
import type { Refusal } from "./voice.ts";
import { type Gender, VOICES } from "./voices.ts";

const TIRED: Refusal = { refused: "limit", message: "Talking to authors isn't available for the rest of today. Please come back tomorrow." };
const BUSY: Refusal = { refused: "not_available", message: "The author couldn't answer. Please try again in a minute." };
/** What to tell the reader. The real reason goes to the log. */
function refusalFor(e: unknown): Refusal {
  console.warn(JSON.stringify({ chat: (e as Error).message }));
  return e instanceof Paused ? TIRED : BUSY;
}

/** Whether readers can talk about this book: its story, both texts, an approved profile, the bot check and a known price all have to be there. preview: an admin tries out a profile first. */
async function readyFor(env: Env, book: Book, preview: boolean): Promise<boolean> {
  if (!book.stories.length) return false;
  if (isSample(env)) { if (book.id !== "godaan") return false; await prepareSample(env, book.id, book.author.id); }
  else if (!turnstileKeys(env) || new Date().toISOString().slice(0, 10) > LLM_PRICE_UNTIL) return false;
  const r = await env.DB.prepare("SELECT (SELECT count(*) FROM chat_corpora WHERE id IN (?1, ?2)) AS texts, (SELECT state FROM chat_profiles WHERE author_id = ?3) AS state")
    .bind(bookCorpus(book.id), authorCorpus(book.author.id), book.author.id).first<{ texts: number; state: string | null }>();
  return r!.texts === 2 && (r!.state === "approved" || (preview && r!.state !== null));
}
const languagesOf = (env: Env) => (isSample(env) ? SAMPLE_CHAT_LANGUAGES : LANGUAGES.map(l => l.code as string));

async function leftToday(db: D1Database, user: string | null): Promise<ChatOffer["left"]> {
  const { results } = await db.prepare("SELECT kind, count(*) AS n FROM chat_uses WHERE user_id = ? AND created_at >= date('now') GROUP BY kind").bind(user).all<{ kind: string; n: number }>();
  const used = (kind: string) => results.find(r => r.kind === kind)?.n ?? 0;
  return { messages: Math.max(0, LIMITS.chatMessagesPerPerson - used("message")), voices: Math.max(0, LIMITS.chatVoicesPerPerson - used("voice")) };
}

export async function chatOffer(env: Env, book: Book, user: string | null, preview: boolean): Promise<ChatOffer | null> {
  if (!(await readyFor(env, book, preview))) return null;
  const { results: cards } = await env.DB.prepare("SELECT s.language, f.question FROM flashcards f JOIN stories s ON s.id = f.story_id WHERE s.book_id = ? AND s.status = 'ready' AND f.position <= 2 ORDER BY f.position").bind(book.id).all<{ language: string; question: string }>();
  const questions: Record<string, string[]> = {};
  for (const c of cards) (questions[c.language] ??= []).push(c.question);
  const { results: chats } = await env.DB.prepare(`SELECT c.id, c.language, c.updated_at AS at, m.text AS first FROM chats c JOIN chat_messages m ON m.id = (SELECT min(id) FROM chat_messages WHERE chat_id = c.id)
    WHERE c.user_id = ? AND c.book_id = ? ORDER BY c.updated_at DESC, m.id DESC`).bind(user, book.id).all<ChatSummary>();
  return { book, languages: languagesOf(env), sample: isSample(env), left: await leftToday(env.DB, user), questions, chats };
}

/** Deletes the recordings first: once the rows are gone nobody knows which they were. */
async function forget(env: Env, where: string, ...values: (string | number)[]) {
  const { results } = await env.DB.prepare(`SELECT m.audio_key AS k FROM chat_messages m JOIN chats c ON c.id = m.chat_id WHERE m.audio_key IS NOT NULL AND ${where}`).bind(...values).all<{ k: string }>();
  if (results.length) await new R2FileStore(env.FILES).delete(results.map(r => r.k));
  await env.DB.prepare(`DELETE FROM chats AS c WHERE ${where}`).bind(...values).run();
}
export const deleteChat = (env: Env, user: string, chat: string) => forget(env, "c.user_id = ? AND c.id = ?", user, chat);
export const deleteChats = (env: Env, user: string) => forget(env, "c.user_id = ?", user);

export async function startChat(env: Env, book: Book, user: string, language: string, preview: boolean): Promise<{ id: string } | Refusal | null> {
  if (!languagesOf(env).includes(language) || !(await readyFor(env, book, preview))) return null;
  await forget(env, `c.updated_at < strftime('%Y-%m-%dT%H:%M:%SZ','now','-${LIMITS.chatKeptDays} days')`);
  const id = crypto.randomUUID();
  const made = await env.DB.prepare("INSERT INTO chats (id, user_id, book_id, language) SELECT ?1, ?2, ?3, ?4 WHERE (SELECT count(*) FROM chats WHERE user_id = ?2) < ?5 RETURNING id").bind(id, user, book.id, language, LIMITS.chatsPerPerson).first();
  return made ? { id } : { refused: "limit", message: "You have a lot of conversations. Please delete one first." };
}

type Row = Omit<ChatMessage, "guess" | "leftOut"> & { guess: number; leftOut: number };
const toMessage = (r: Row): ChatMessage => ({ ...r, guess: !!r.guess });
const MESSAGE = "id, who, kind, language, text, guess, left_out AS leftOut";
type Own = { id: string; bookId: string; language: string; summary: string; summedTo: number };
export const ownChat = (db: D1Database, user: string, chat: string) =>
  db.prepare("SELECT id, book_id AS bookId, language, summary, summed_to AS summedTo FROM chats WHERE id = ? AND user_id = ?").bind(chat, user).first<Own>();
export async function readChat(env: Env, user: string, chat: string): Promise<Chat | null> {
  const c = await ownChat(env.DB, user, chat);
  if (!c) return null;
  const { results } = await env.DB.prepare(`SELECT ${MESSAGE} FROM chat_messages WHERE chat_id = ? ORDER BY id`).bind(chat).all<Row>();
  return { id: c.id, bookId: c.bookId, language: c.language, messages: results.map(toMessage) };
}

/** The passages of a novel and of the author's own writings that have most to do with a text. close: the novel's last pages come along. */
async function findPassages(env: Env, studio: Studio, book: Book, about: string, close: boolean): Promise<Passage[]> {
  const files = new R2FileStore(env.FILES), question = await studio.chat.find(about), wanted: [string, number, number][] = [];
  for (const [corpus, count] of [[bookCorpus(book.id), LIMITS.chatFromBook], [authorCorpus(book.author.id), LIMITS.chatFromAuthor]] as const) {
    const [file, row] = await Promise.all([files.get(vectorFile(corpus)), env.DB.prepare("SELECT counts, targets FROM chat_corpora WHERE id = ?").bind(corpus).first<{ counts: string; targets: string }>()]);
    if (!file || !row) throw new Error(`${corpus} is not indexed`);
    const counts = JSON.parse(row.counts) as number[], total = counts.reduce((a, b) => a + b, 0), last = close && corpus.startsWith("book:") ? [total - 2, total - 1].filter(i => i >= 0) : [];
    const chosen = [...new Set([...last, ...closest(await new Response(file.body).arrayBuffer(), question, count, JSON.parse(row.targets) as number[])])].slice(0, count).sort((a, b) => a - b);
    for (let at of chosen) {
      let part = 0;
      while (at >= counts[part]!) at -= counts[part++]!;
      wanted.push([corpus, part + 1, at]);
    }
  }
  const { results } = await env.DB.prepare(`SELECT p.corpus, p.part, p.n, p.place, p.text, p.events FROM json_each(?) w JOIN chat_passages p
    ON p.corpus = w.value ->> 0 AND p.part = w.value ->> 1 AND p.n = w.value ->> 2 ORDER BY w.key`).bind(JSON.stringify(wanted)).all<Omit<Passage, "events"> & { events: string }>();
  return results.map(p => ({ ...p, events: JSON.parse(p.events) as string[] }));
}

/** The approved telling of the whole book. A few passages can't show how a story hangs together. */
async function toldStory(db: D1Database, bookId: string, language: string): Promise<string> {
  const { results } = await db.prepare(`SELECT narration FROM scenes WHERE part = 'story' AND story_id = (SELECT s.id FROM stories s JOIN books b ON b.id = s.book_id WHERE s.book_id = ?1 AND s.status = 'ready'
    ORDER BY s.language = ?2 DESC, substr(s.language, 1, 2) = substr(b.original_language, 1, 2) DESC, s.created_at LIMIT 1) ORDER BY position`).bind(bookId, language).all<{ narration: string }>();
  return results.map(r => r.narration).join("\n");
}

type Say = { text: string; kind: ChatKind; language: string };
/** What a reader sends, or null if it can't be used. */
export function parseSay(env: Env, body: unknown): Say | null {
  const { text, kind = "say", language } = (body ?? {}) as Partial<Record<keyof Say, unknown>>;
  const clean = typeof text === "string" ? text.normalize("NFC").trim() : "";
  return clean && clean.length <= LIMITS.chatChars && (kind === "say" || kind === "ending") && typeof language === "string" && languagesOf(env).includes(language) ? { text: clean, kind, language } : null;
}

/** Answers one message, a sentence at a time. later: keeps the work going when the reader has left, so that a paid answer is still there when they come back. */
export async function answer(env: Env, user: string, chat: Own, book: Book, say: Say, preview: boolean, later: (work: Promise<unknown>) => void): Promise<Refusal | ReadableStream<Uint8Array> | null> {
  if (!(await readyFor(env, book, preview))) return null;
  const use = await claimUse(env.DB, "chat_uses", "message", user, { mine: LIMITS.chatMessagesPerPerson, all: LIMITS.chatMessagesPerDay });
  if (!("id" in use)) return { refused: "limit", message: use.own ? "You've sent all your messages for today. Please come back tomorrow." : TIRED.message };
  const studio = chatStudio(env), { author } = book;
  let kind = say.kind, refuse: Refused = null, story: string, passages: Passage[], pieces: AsyncIterable<string>, before: (Turn & { id: number })[];
  try {
    const [profile, turns, told] = await Promise.all([
      env.DB.prepare("SELECT items FROM chat_profiles WHERE author_id = ?").bind(author.id).first<string>("items"),
      env.DB.prepare("SELECT id, who, kind, text FROM chat_messages WHERE chat_id = ? AND id > ? ORDER BY id").bind(chat.id, chat.summedTo).all<Turn & { id: number }>(),
      toldStory(env.DB, book.id, say.language),
    ]);
    story = told; before = turns.results;
    const previous = before.at(-1);
    const about = await studio.chat.judge({ state: { message: say.text, ...(previous && { before: previous.text }) }, questions: ABOUT_MESSAGE });
    refuse = (["hateful", "politics", "living"] as const).find(q => about[q]! > 0.6) ?? null;
    if (refuse) kind = "say"; else if (about.ending! > 0.6) kind = "ending";
    passages = await findPassages(env, studio, book, previous ? `${say.text}\n${previous.text.slice(-300)}` : say.text, kind === "ending" || about.close! > 0.6);
    pieces = await studio.chat.reply(chatRequest({
      book: book.title, author: author.name, years: `${author.birthYear}-${author.deathYear}`, language: say.language, profile: JSON.parse(profile!) as ProfileItem[], story, passages, summary: chat.summary, before, message: say.text, kind, refuse,
    }));
  } catch (e) {
    if (e instanceof NotCharged || e instanceof Paused) await freeUse(env.DB, "chat_uses", use.id);
    return refusalFor(e);
  }

  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(out) {
      let gone = false;
      const tell = (line: ChatLine) => { if (!gone) try { out.enqueue(encoder.encode(`${JSON.stringify(line)}\n`)); } catch { gone = true; } };
      const work = (async () => {
        const texts = passages.map(p => p.text), named = new Set<number>();
        let shown = "", waiting = "", leftOut = 0, guess = false, full = false, told = false;
        const show = (sentence: string) => {
          const s: Checked | null = checkSentence(sentence, texts, kind === "ending"), script = findLanguage(say.language)!.script;
          if (!s) return tell({ leftOut: ++leftOut });
          if (!s.text.trim() || full) return;
          if (shown && shown.length + s.text.length > LIMITS.chatReplyChars) { full = true; return; }
          s.text = oneScript(s.text, script);
          s.passages.forEach(i => named.add(i)); guess ||= s.guess; told ||= s.story; shown += s.text;
          tell({ text: s.text });
        };
        tell({ kind });
        for await (const piece of pieces) {
          const { whole, rest } = takeSentences(waiting + piece);
          whole.forEach(show); waiting = rest;
        }
        // What is left without an end was cut off, unless it is all there is.
        const { whole, rest } = takeSentences(`${waiting}\n`);
        whole.forEach(show);
        if (!shown && !leftOut && rest.trim()) show(rest);
        shown = shown.trim();
        if (!shown) return tell({ removed: true });
        const wrong = await studio.chat.judge({ state: { answer: shown, ...(kind === "say" && { passages: [story, ...passages.flatMap(p => [...p.events, p.text])].join("\n\n") }) }, questions: { ...ABOUT_ANSWER, ...(kind === "say" && !refuse && { invents: INVENTS }) } });
        console.log(JSON.stringify({ chat: "checked", ...wrong, passages: named.size, leftOut }));
        if (wrong.hateful! > 0.6 || wrong.today! > 0.6 || (wrong.invents ?? 0) > INVENTED) {
          console.warn(JSON.stringify({ chat: "answer removed", hateful: wrong.hateful, today: wrong.today, invents: wrong.invents }));
          return tell({ removed: true });
        }
        const insert = "INSERT INTO chat_messages (chat_id, who, kind, language, text, passages, guess, left_out) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE EXISTS (SELECT 1 FROM chats WHERE id = ?1)"; // it may have been deleted meanwhile
        const cited = JSON.stringify([...[...named].map(i => [passages[i]!.corpus, passages[i]!.part, passages[i]!.n]), ...(told ? [["story", 0, 0]] : [])]);
        const [reader, mine] = await env.DB.batch<Row>([
          env.DB.prepare(`${insert} RETURNING ${MESSAGE}`).bind(chat.id, "reader", kind, say.language, say.text, "[]", 0, 0),
          env.DB.prepare(`${insert} RETURNING ${MESSAGE}`).bind(chat.id, "author", kind, say.language, shown, cited, Number(kind === "say" && !refuse && (guess || (!named.size && !told && shown.length > 200))), leftOut),
          env.DB.prepare("UPDATE chats SET updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now'), language = ? WHERE id = ?").bind(say.language, chat.id),
        ]);
        if (!mine!.results[0]) return tell({ removed: true });
        tell({ done: { reader: toMessage(reader!.results[0]!), author: toMessage(mine!.results[0]) }, left: await leftToday(env.DB, user) });
        // Only the last few messages go along with each question; what came before is kept as short notes.
        const all: (Turn & { id: number })[] = [...before, { ...reader!.results[0]!, id: reader!.results[0]!.id }, { ...mine!.results[0], id: mine!.results[0].id }], old = all.length > 8 ? all.slice(0, -4) : [];
        if (!old.length) return;
        try {
          const notes = (await studio.chat.sum(summaryRequest(chat.summary, old, author.name))).trim().slice(0, 1_000);
          await env.DB.prepare("UPDATE chats SET summary = ?, summed_to = ? WHERE id = ? AND summed_to = ?").bind(notes, old.at(-1)!.id, chat.id, chat.summedTo).run();
        } catch (e) { console.warn(JSON.stringify({ chat: "no notes", error: (e as Error).message })); } // the next answer tries again
      })().catch(e => tell({ failed: refusalFor(e).message })).finally(() => { if (!gone) try { out.close(); } catch { /* the reader has left */ } });
      later(work);
    },
  });
}
/** Set from live trials: see PROGRESS.md. */
const INVENTED = 0.7;

/** Reads one answer aloud, once: after that the same recording is used. */
export async function speakMessage(env: Env, user: string, chat: string, message: number): Promise<ChatVoice | Refusal | null> {
  const m = await env.DB.prepare(`SELECT m.text, m.language, m.audio_key AS key, m.audio_ms AS ms, a.voice, a.narrator_gender AS gender, b.original_language AS original
    FROM chat_messages m JOIN chats c ON c.id = m.chat_id JOIN books b ON b.id = c.book_id JOIN authors a ON a.id = b.author_id WHERE m.id = ? AND m.who = 'author' AND c.id = ? AND c.user_id = ?`)
    .bind(message, chat, user).first<{ text: string; language: string; key: string | null; ms: number; voice: string | null; gender: Gender | null; original: string }>();
  const language = m && findLanguage(m.language);
  if (!language || !m.gender) return null;
  const audio = `/api/chats/${chat}/messages/${message}/voice`;
  if (m.key) return { audio, durationMs: m.ms };
  const use = await claimUse(env.DB, "chat_uses", "voice", user, { mine: LIMITS.chatVoicesPerPerson, all: LIMITS.chatVoicesPerDay });
  if (!("id" in use)) return { refused: "limit", message: use.own ? "You've heard all your spoken answers for today. You can go on reading." : "Spoken answers aren't available for the rest of today. You can go on reading." };
  const files = new R2FileStore(env.FILES), key = `chat/voice/${crypto.randomUUID()}`;
  try {
    const voice = (m.language === originalStoryLanguage(m.original) && m.voice) || VOICES[language.code][m.gender];
    const sound = await chatStudio(env).chat.speak(m.text, m.language, voice);
    await files.put(key, sound.data, sound.contentType);
    const kept = await env.DB.prepare("UPDATE chat_messages SET audio_key = ?, audio_ms = ? WHERE id = ? AND audio_key IS NULL RETURNING id").bind(key, Math.round(sound.durationMs), message).first();
    if (kept) return { audio, durationMs: Math.round(sound.durationMs) };
    await files.delete([key]); // the chat was deleted meanwhile, or two asked at once
    const other = await env.DB.prepare("SELECT audio_ms AS ms FROM chat_messages WHERE id = ? AND audio_key IS NOT NULL").bind(message).first<number>("ms");
    return other === null ? null : { audio, durationMs: other };
  } catch (e) {
    if (e instanceof Fatal || e instanceof NotCharged || e instanceof Paused) await freeUse(env.DB, "chat_uses", use.id);
    const r = refusalFor(e);
    return r === TIRED ? { ...TIRED, message: "Spoken answers aren't available for the rest of today. You can go on reading." } : { refused: "not_available", message: "We couldn't read that aloud. Please try again in a minute." };
  }
}
export async function readVoice(env: Env, user: string, chat: string, message: number) {
  const key = await env.DB.prepare("SELECT m.audio_key AS k FROM chat_messages m JOIN chats c ON c.id = m.chat_id WHERE m.id = ? AND c.id = ? AND c.user_id = ?").bind(message, chat, user).first<string | null>("k");
  return key ? new R2FileStore(env.FILES).get(key) : null;
}
