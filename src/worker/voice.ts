import type { Book, TalkCall, TalkOffer } from "../shared/api.ts";
import { languageName, originalStoryLanguage } from "../shared/languages.ts";
import { LIMITS } from "./config.ts";
import { Fatal, NotCharged, Paused } from "./pipeline/errors.ts";
import { createStudio } from "./pipeline/studio.ts";
import { readEvents } from "./plans.ts";
import { createProviders } from "./providers/index.ts";
import { parseAgent } from "./providers/talker.ts";
import type { Media } from "./providers/types.ts";
import { R2FileStore } from "./storage.ts";
import { isSample, readManifest, storyId } from "./stories.ts";

type Kind = "dictate" | "talk";
export type Refusal = { refused: "limit" | "not_available" | "unclear"; message: string };

/** Counts a use in one atomic statement, so nobody passes a limit by asking twice at once. */
async function claim(db: D1Database, user: string, kind: Kind): Promise<string | Refusal> {
  const [mine, all] = kind === "talk" ? [LIMITS.talksPerPerson, LIMITS.talksPerDay] : [LIMITS.dictationsPerPerson, LIMITS.dictationsPerDay];
  const id = crypto.randomUUID(), today = "FROM voice_uses WHERE kind = ?3 AND created_at >= date('now')";
  const [, made, count] = await db.batch<{ id?: string; n?: number }>([
    db.prepare("DELETE FROM voice_uses WHERE created_at < date('now','-1 day')"),
    db.prepare(`INSERT INTO voice_uses (id, user_id, kind) SELECT ?1, ?2, ?3 WHERE (SELECT count(*) ${today} AND user_id = ?2) < ?4 AND (SELECT count(*) ${today}) < ?5 RETURNING id`).bind(id, user, kind, mine, all),
    db.prepare("SELECT count(*) AS n FROM voice_uses WHERE kind = ? AND user_id = ? AND created_at >= date('now')").bind(kind, user),
  ]);
  if (made!.results.length) return id;
  const own = count!.results[0]!.n! >= mine;
  return { refused: "limit", message: kind === "talk"
    ? own ? "You've had all your conversations for today. Please come back tomorrow." : "All of today's conversations are taken. Please come back tomorrow."
    : own ? "You've used speaking a lot today. Please type instead." : "Speaking isn't available for the rest of today. Please type instead." };
}

/** Not part of any story's budget. The daily and total limits hold. */
const studioOf = (env: Env) => createStudio({ db: env.DB, files: new R2FileStore(env.FILES), providers: createProviders(env), mode: env.PROVIDER_MODE ?? "mock", storyId: null });

/** Runs one use. A use that cost nothing doesn't count against anyone. */
async function using<T>(env: Env, user: string, kind: Kind, work: (id: string) => Promise<T>): Promise<T | Refusal> {
  const id = await claim(env.DB, user, kind);
  if (typeof id !== "string") return id;
  try { return await work(id); } catch (e) {
    console.warn(JSON.stringify({ voice: kind, error: (e as Error).message }));
    if (e instanceof NotCharged || e instanceof Paused) await env.DB.prepare("DELETE FROM voice_uses WHERE id = ?").bind(id).run();
    if (e instanceof Paused) return { refused: "limit", message: kind === "talk" ? "Conversations aren't available for the rest of today." : "Speaking isn't available for the rest of today. Please type instead." };
    if (e instanceof Fatal) return { refused: "unclear", message: "We couldn't read that recording. Please try again, or type instead." };
    return { refused: "not_available", message: kind === "talk" ? "The line is busy. Please try again in a minute." : "We couldn't write that down. Please try again, or type instead." };
  }
}

/** Speech to tidy text, for the person to check. Neither the recording nor the text is kept here. */
export const dictate = (env: Env, user: string, audio: Media) =>
  using(env, user, "dictate", async () => ({ text: (await studioOf(env).dictate(audio)).trim() }));

/** Live calls need an agent that has read this book, and a working bot check. */
export function talkOffer(env: Env, book: Book): TalkOffer | null {
  const { SARVAM_TALK_AGENT, SARVAM_TALK_BOOKS, TURNSTILE_SECRET } = env as { SARVAM_TALK_AGENT?: string; SARVAM_TALK_BOOKS?: string; TURNSTILE_SECRET?: string };
  const ready = isSample(env) || (parseAgent(SARVAM_TALK_AGENT) && TURNSTILE_SECRET && (SARVAM_TALK_BOOKS ?? "").split(",").map(b => b.trim()).includes(book.id));
  return ready ? { minutes: LIMITS.talkMinutes } : null;
}
/** The address works once and carries no key. The browser talks to Sarvam itself. */
export const openTalk = (env: Env, user: string) =>
  using(env, user, "talk", async (id): Promise<TalkCall> => ({ id, line: await studioOf(env).talk() }));

/** All the agent may know about a book: the approved story, what our reading found in each chapter, and lines checked against the text. */
export async function talkKnowledge(env: Env, book: Book): Promise<string | null> {
  const language = originalStoryLanguage(book.originalLanguage), story = await readManifest(env, book.id, language);
  if (!story) return null;
  const events = await readEvents(env.DB, storyId(book.id, language)), chapters = [...new Set(events.map(e => e.chapter))];
  return [
    `# ${book.title} by ${book.author.name}`, `Everything below comes from the text of the book, which is in ${languageName(language)}.`,
    "## The story, as the caller heard it", ...story.parts.story.map(s => `### ${s.title}\n${s.subtitles.map(l => l.text).join(" ")}`),
    ...(chapters.length ? ["## What happens in each chapter", ...chapters.map(c => `### Chapter ${c}\n${events.filter(e => e.chapter === c).map(e => `- ${e.text}`).join("\n")}`)] : []),
    ...(story.cards.length ? ["## Questions to talk about", ...story.cards.map(c => `### ${c.question}\nOne way to see it: ${c.answer} ${c.reasoning}\nA line from the book: "${c.quote}"`)] : []),
  ].join("\n\n") + "\n";
}
