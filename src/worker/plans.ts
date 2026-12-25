import type { Book, PlanAnswer, PlanOptions, PlanState } from "../shared/api.ts";
import { originalStoryLanguage } from "../shared/languages.ts";
import { LIMITS, PRICES } from "./config.ts";
import { CREDITS } from "./pipeline/cards.ts";
import { foreignWords, quotedIn } from "./pipeline/draft.ts";
import { Fatal, NotCharged, Paused, Rejected } from "./pipeline/errors.ts";
import { squash } from "./pipeline/text.ts";
import type { PlanRequest } from "./providers/types.ts";
import { findQuotes } from "./quotes.ts";
import { type Chapter, chaptersOf } from "./sources.ts";
import { isSample, pipelineDeps, storyId } from "./stories.ts";
import { sourceOf } from "./text-source.ts";

/** What is kept of a day: its last chapter, counted from 1, and what to think about. */
export type StoredDay = { to: number; question: string | null };
type BookEvent = PlanRequest["chapters"][number]["events"][number] & { chapter: number };

const CHARS_PER_MINUTE = 900; // our guess for unhurried reading in an Indian script; the app says "about"

/** Splits the chapters so that the days are about equally long. Every day gets at least one. */
export function evenDays(sizes: number[], days: number): number[] {
  const total = sizes.reduce((a, b) => a + b, 0), out: number[] = [];
  for (let day = 1, at = 0, read = 0; day <= days; day++) {
    const most = sizes.length - (days - day);
    do read += sizes[at++]!; while (at < most && (day === days || read + sizes[at]! / 2 <= (total * day) / days));
    out.push(at);
  }
  return out;
}
const heaviest = (sizes: number[], ends: number[]) => Math.max(...ends.map((to, i) => sizes.slice(ends[i - 1] ?? 0, to).reduce((a, b) => a + b, 0)));

/** The agent's days if they cover every chapter once, in order, with no day far too long. Otherwise our own. */
export function dividedBy(answer: unknown[], sizes: number[], days: number): number[] {
  const ends = answer.map(d => (d as { lastChapter?: unknown } | null)?.lastChapter) as number[], even = evenDays(sizes, days);
  const whole = ends.length === days && ends.at(-1) === sizes.length && ends.every((n, i) => Number.isInteger(n) && n > (ends[i - 1] ?? 0));
  return whole && heaviest(sizes, ends) <= 1.5 * heaviest(sizes, even) ? ends : even;
}

/** Why a question can't be shown, or null. Quotes are checked separately, against the whole book. */
export function questionProblem(question: string, language: string): string | null {
  if (!question || question.length > 220) return "empty or too long";
  if (!question.endsWith("?")) return "not a question";
  if (/https?:|www\.|\.(com|org|net|in)\b/i.test(question)) return "names a website";
  if (CREDITS.test(question)) return "credits a view to someone";
  if (/\b\d+\.\d+\b/.test(question)) return "names an event by its id";
  if (/पाठक|পাঠক|\bthe reader\b/i.test(question)) return "talks about the reader, not to them";
  if (/(^|\s)(तुमने|आपने|তুমি|আপনি)(\s|$)|\bdid(n't)? you\b/i.test(question)) return "asks the reader what they did in the story";
  return foreignWords(question, language).length ? "in the wrong language" : null;
}

/** Turns the agent's answer into days. A question goes to the day in which its event is read, whatever day the agent put it on. */
export async function checkPlan(answer: unknown, { sizes, days, events, language }: { sizes: number[]; days: number; events: BookEvent[]; language: string }, inBook: (quotes: string[]) => Promise<Set<string>>): Promise<StoredDay[]> {
  const given = (answer as { days?: unknown } | null)?.days;
  if (!Array.isArray(given)) throw new Rejected("The agent gave no days");
  const ends = dividedBy(given, sizes, days), out: StoredDay[] = ends.map(to => ({ to, question: null }));
  const dayOf = (chapter: number) => ends.findIndex(to => chapter <= to), chapterOf = new Map(events.map(e => [e.id, e.chapter]));
  const asked = (given as { eventId?: unknown; question?: unknown }[]).flatMap(d => {
    const chapter = chapterOf.get(String(d?.eventId)), question = typeof d?.question === "string" ? squash(d.question) : "";
    return chapter && !questionProblem(question, language) ? [{ day: dayOf(chapter), question }] : [];
  });
  const quotes = asked.flatMap(a => quotedIn(a.question)), found = await inBook(quotes);
  for (const { day, question } of asked) if (quotedIn(question).every(q => found.has(q))) out[day]!.question ??= question;
  const possible = new Set(events.map(e => dayOf(e.chapter))).size, usable = out.filter(d => d.question).length;
  if (usable * 2 < possible) throw new Rejected(`Only ${usable} of ${possible} questions passed the checks`);
  return out;
}

/** The book's chapters with their lengths, known or average. */
async function readChapters(env: Env, book: Book): Promise<{ chapters: Chapter[]; sizes: number[]; measured: boolean; original: string }> {
  const original = storyId(book.id, originalStoryLanguage(book.originalLanguage)), found = await sourceOf(env.DB, book.id);
  const chapters = found ? chaptersOf(found.source, book.source.url) : [];
  const { results } = await env.DB.prepare("SELECT CAST(page AS INTEGER) AS chapter, sum(length(text)) AS chars FROM passages WHERE story_id = ? GROUP BY 1").bind(original).all<{ chapter: number; chars: number }>();
  const known = new Map(results.map(r => [r.chapter, r.chars])), average = found?.chars ? found.chars / chapters.length : null;
  return { chapters, original, measured: average !== null || known.size === chapters.length, sizes: chapters.map((_, i) => known.get(i + 1) ?? average ?? 10_000) };
}

/** What the story's own reading of the book found in each chapter, a few events from each. */
export async function readEvents(db: D1Database, original: string): Promise<BookEvent[]> {
  const [passages, jobs] = await db.batch([
    db.prepare("SELECT page FROM passages WHERE story_id = ?1 ORDER BY CAST(page AS INTEGER), CAST(substr(page, instr(page, '/') + 1) AS INTEGER), n").bind(original),
    db.prepare("SELECT CAST(substr(stage, 9) AS INTEGER) AS passage, output FROM jobs WHERE story_id = ?1 AND stage LIKE 'extract:%' AND status = 'done' ORDER BY 1").bind(original),
  ]) as [D1Result<{ page: string }>, D1Result<{ passage: number; output: string }>];
  const byChapter = new Map<number, string[]>();
  for (const { passage, output } of jobs.results) {
    const chapter = parseInt(passages.results[passage - 1]?.page ?? "", 10);
    if (chapter) byChapter.set(chapter, [...(byChapter.get(chapter) ?? []), ...(JSON.parse(output) as { events: { text: string }[] }).events.map(e => e.text.slice(0, 200))]);
  }
  const few = (all: string[]) => Array.from({ length: Math.min(LIMITS.eventsPerChapter, all.length) }, (_, i, n = Math.min(LIMITS.eventsPerChapter, all.length)) => all[Math.floor((i * all.length) / n)]!);
  return [...byChapter].flatMap(([chapter, all]) => few(all).map((text, i) => ({ id: `${chapter}.${i + 1}`, chapter, text })));
}

type Row = { status: "making" | "ready" | "failed"; attempts: number; job: string | null; plan: string | null; age: number };
const SELECT = "SELECT days, status, attempts, job, plan, unixepoch('now') - unixepoch(started_at) AS age FROM reading_plans WHERE story_id = ?";
const readRow = (env: Env, id: string, days: number) => env.DB.prepare(`${SELECT} AND days = ?`).bind(id, days).first<Row>();

/** Live plans need the agent and its price. Until someone has tried it and written the price down, only plans already made are shown. */
export const canPlan = (env: Env) => isSample(env) || (!!(env as { SARVAM_PLANNER_ID?: string }).SARVAM_PLANNER_ID && PRICES.agentRun !== null);
/** Visitors also need a working bot check. */
const visitorsPlan = (env: Env) => canPlan(env) && (isSample(env) || !!(env as { TURNSTILE_SECRET?: string }).TURNSTILE_SECRET);
const daysFor = (chapters: number) => LIMITS.planDays.filter(d => d <= chapters);

export async function planOptions(env: Env, book: Book, language: string): Promise<PlanOptions> {
  const [{ chapters }, { results }] = await Promise.all([readChapters(env, book), env.DB.prepare(SELECT).bind(storyId(book.id, language)).all<Row & { days: number }>()]);
  const open = visitorsPlan(env);
  return { chapters: chapters.length, options: daysFor(chapters.length).map(days => {
    const row = results.find(r => r.days === days), again = open && (!row || row.attempts < LIMITS.planTries);
    return { days, state: (row && row.status !== "failed" ? row.status : again ? "can-make" : "unavailable") satisfies PlanState };
  }) };
}

const planner = (env: Env, id: string) => pipelineDeps(env, id).studio.plan;

export type PlanStart = { state: "making" | "ready" } | { refused: "not_found" | "limit" | "not_available"; message: string };
/** Hands the work to the agent, once however many people ask. The answer is fetched by readPlan. */
export async function startPlan(env: Env, book: Book, language: string, days: number): Promise<PlanStart> {
  const id = storyId(book.id, language), { chapters, sizes, original } = await readChapters(env, book);
  if (!daysFor(chapters.length).includes(days)) return { refused: "not_found", message: "We don't have a plan for that many days." };
  const before = await readRow(env, id, days);
  if (before && before.status !== "failed") return { state: before.status };
  if (!canPlan(env)) return { refused: "not_available", message: "New reading plans aren't available right now." };
  if (before && before.attempts >= LIMITS.planTries) return { refused: "not_available", message: "We couldn't make this plan. Try another number of days." };
  const claimed = await env.DB.prepare(`INSERT INTO reading_plans (story_id, days, status) SELECT ?1, ?2, 'making'
      WHERE (SELECT count(*) FROM reading_plans WHERE started_at >= date('now')) < ?3
    ON CONFLICT (story_id, days) DO UPDATE SET status = 'making', attempts = attempts + 1, job = NULL, started_at = excluded.started_at WHERE status = 'failed' AND attempts < ?4
    RETURNING attempts`).bind(id, days, LIMITS.plansPerDay, LIMITS.planTries).first<number>("attempts");
  if (claimed === null) return (await readRow(env, id, days))?.status === "making" ? { state: "making" } : { refused: "limit", message: "No more plans can be made today. Please try again tomorrow." };
  try {
    const events = await readEvents(env.DB, original);
    const job = await planner(env, id).start({ title: book.title, author: book.author.name, language, days,
      chapters: chapters.map((_, i) => ({ chapter: i + 1, length: Math.round(sizes[i]!), events: events.filter(e => e.chapter === i + 1).map(({ id, text }) => ({ id, text })) })) }, claimed);
    await env.DB.prepare("UPDATE reading_plans SET job = ? WHERE story_id = ? AND days = ? AND status = 'making'").bind(job, id, days).run();
    return { state: "making" };
  } catch (e) {
    const free = e instanceof NotCharged || e instanceof Paused; // a try that cost nothing doesn't count
    await env.DB.prepare("UPDATE reading_plans SET status = 'failed', attempts = attempts - ? WHERE story_id = ? AND days = ? AND status = 'making'").bind(free ? 1 : 0, id, days).run();
    console.warn(JSON.stringify({ plan: id, days, error: (e as Error).message }));
    return { refused: "not_available", message: "The planner is busy. Please try again in a minute." };
  }
}

/** The plan, or how far it is. Whoever asks first after the agent is done checks its answer and saves it. */
export async function readPlan(env: Env, book: Book, language: string, days: number): Promise<PlanAnswer | null> {
  const id = storyId(book.id, language), row = await readRow(env, id, days);
  if (!row) return null;
  const read = await readChapters(env, book);
  const failed = (tries: number): PlanAnswer => ({ state: "failed", canStart: visitorsPlan(env) && tries < LIMITS.planTries });
  if (row.status === "failed") return failed(row.attempts);
  let days_: StoredDay[] | null = row.plan ? JSON.parse(row.plan) : null;
  if (!days_) {
    // Without a job, the request that started this may still be about to save one.
    const finish = (status: string, plan: string | null) => env.DB.prepare("UPDATE reading_plans SET status = ?1, plan = ?2 WHERE story_id = ?3 AND days = ?4 AND status = 'making' AND job IS ?5").bind(status, plan, id, days, row.job).run();
    const late = row.age > (row.job ? LIMITS.planSeconds : 60);
    try {
      const answer = row.job ? await planner(env, id).result(row.job) : null;
      if (answer === null) { if (!late) return { state: "making" }; throw new Rejected("The agent took too long"); }
      days_ = await checkPlan(answer, { sizes: read.sizes, days, language, events: await readEvents(env.DB, read.original) }, quotes => findQuotes(env.DB, read.original, quotes));
      await finish("ready", JSON.stringify(days_));
    } catch (e) {
      console.warn(JSON.stringify({ plan: id, days, error: (e as Error).message }));
      // A fault on the way to the agent says nothing about its answer, which is paid for: the next request asks again.
      if (!(e instanceof Fatal || e instanceof Rejected) && !late) return { state: "making" };
      await finish("failed", null);
      return failed(row.attempts);
    }
  }
  return { state: "ready", plan: { days: days_.map(({ to, question }, i) => {
    const from = days_[i - 1]?.to ?? 0, minutes = read.sizes.slice(from, to).reduce((a, b) => a + b, 0) / CHARS_PER_MINUTE;
    return { chapters: read.chapters.slice(from, to), minutes: read.measured ? Math.max(5, Math.round(minutes / 5) * 5) : null, question };
  }) } };
}
