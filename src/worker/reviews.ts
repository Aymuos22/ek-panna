import type { Draft, DraftChange, DraftScene, Part, Review, ReviewItem, ReviewState } from "../shared/api.ts";
import { originalStoryLanguage } from "../shared/languages.ts";
import { LIMITS, PRICES } from "./config.ts";
import { findBook } from "./books.ts";
import { checkCard } from "./pipeline/cards.ts";
import { PARTS, blockers, charsOf, checkNarration, sceneRequest } from "./pipeline/draft.ts";
import { Fatal } from "./pipeline/errors.ts";
import { askPrism, askSecond, bookAround, relevant } from "./pipeline/compare.ts";
import { isSample, pipelineDeps, startStory } from "./stories.ts";

type Row = { id: string; bookId: string; language: string; review: ReviewState; version: number; draft: string; variant: number; book: string; author: string; originalLanguage: string };
const SELECT = `SELECT s.id, s.book_id AS bookId, s.language, s.review, s.draft_version AS version, s.draft, s.variant, b.title AS book, a.name AS author, b.original_language AS originalLanguage
  FROM stories s JOIN books b ON b.id = s.book_id JOIN authors a ON a.id = b.author_id WHERE s.draft IS NOT NULL AND s.review IN ('waiting','approved')`;

export async function listReviews(env: Env): Promise<ReviewItem[]> {
  const { results } = await env.DB.prepare(`SELECT s.id, s.book_id AS bookId, s.language, s.review AS state, b.title AS book FROM stories s JOIN books b ON b.id = s.book_id
    WHERE s.draft IS NOT NULL AND s.review IN ('waiting','approved') ORDER BY s.review = 'approved', s.created_at DESC`).all<ReviewItem>();
  return results;
}

const load = async (env: Env, id: string) => {
  const row = await env.DB.prepare(`${SELECT} AND s.id = ?`).bind(id).first<Row>();
  return row && { row, draft: JSON.parse(row.draft) as Draft };
};
const present = (env: Env, row: Row, draft: Draft, version = row.version, state = row.review): Review => {
  const original = originalStoryLanguage(row.originalLanguage), chars = charsOf(draft);
  return {
    id: row.id, bookId: row.bookId, book: row.book, author: row.author, language: row.language, state, version, draft, original, canRewrite: row.language === original, chars,
    maxChars: LIMITS.narrationCharsPerStory, voiceInr: Math.ceil(chars * PRICES.ttsChar * 100) / 100, blockers: blockers(draft), sample: isSample(env),
  };
};
export async function readReview(env: Env, id: string): Promise<Review | null> {
  const found = await load(env, id);
  return found && present(env, found.row, found.draft);
}

/** A text can change only while it waits, and only from the version the person was looking at. */
async function open(env: Env, id: string, version: unknown) {
  const found = await load(env, id);
  if (!found) throw new Fatal("There is no text to check for that story.");
  if (found.row.review !== "waiting") throw new Fatal("This text is already approved.");
  if (found.row.version !== version) throw new Fatal(CHANGED);
  return found;
}
const CHANGED = "This text was changed on another page. Reload to see the newest version.";

const text = (v: unknown, name: string, max: number) => {
  if (typeof v !== "string" || !v.trim()) throw new Fatal(`${name} can't be empty.`);
  if (v.length > max) throw new Fatal(`${name} is too long: ${v.length} of ${max} characters.`);
  return v.normalize("NFC").replace(/[ \t]+/g, " ").trim();
};
const sceneAt = (draft: Draft, part: unknown, position: unknown): DraftScene => {
  const x = PARTS.includes(part as Part) ? draft.parts[part as Part][(position as number) - 1] : undefined;
  if (!x) throw new Fatal("There is no such scene.");
  return x;
};
const recheck = (row: Row, part: Part, narration: string, scene: DraftScene) => {
  const written = part === "story" && row.language === originalStoryLanguage(row.originalLanguage);
  return checkNarration(narration, written ? scene.source : null, row.language, written ? LIMITS.sceneCharsMax : LIMITS.narrationCharsPerScene);
};

export async function changeDraft(env: Env, id: string, version: unknown, change: unknown): Promise<Review> {
  const { row, draft } = await open(env, id, version), c = (change ?? {}) as Partial<Record<string, unknown>>;
  if ("part" in c) {
    const x = sceneAt(draft, c.part, c.position);
    const before = x.narration;
    x.title = text(c.title, "The title", 120);
    x.narration = text(c.narration, "The narration", LIMITS.narrationCharsPerScene);
    if (x.narration !== before) delete x.flags; // they were about the old text
    if (x.visual !== null && c.visual !== undefined) x.visual = text(c.visual, "The picture", 600);
    x.problems = recheck(row, c.part as Part, x.narration, x);
  } else if ("card" in c) {
    const at = (c.card as number) - 1, card = draft.cards[at];
    if (!card) throw new Fatal("There is no such card.");
    if (c.remove === true) draft.cards.splice(at, 1);
    else {
      card.question = text(c.question, "The question", 300); card.answer = text(c.answer, "The answer", 400); card.reasoning = text(c.reasoning, "The reasoning", 500);
      if (card.quoteTranslated !== null && c.quoteTranslated !== undefined) card.quoteTranslated = text(c.quoteTranslated, "The translated line", 500);
      // The rule against naming critics holds for people too: we store no sources for them.
      const found = checkCard({ ...card, eventIds: ["x"] }, [{ id: "x", text: "", quote: "" }], () => true);
      if (found.length) throw new Fatal(`This card ${found.join(", and ")}.`);
    }
  } else if ("title" in c) draft.title = text(c.title, "The title", 120);
  else throw new Fatal("Nothing to change.");
  const next = await save(env, row, draft);
  return present(env, row, draft, next);
}
async function save(env: Env, row: Row, draft: Draft): Promise<number> {
  const next = await env.DB.prepare("UPDATE stories SET draft = ?, draft_version = draft_version + 1 WHERE id = ? AND draft_version = ? AND review = 'waiting' RETURNING draft_version")
    .bind(JSON.stringify(draft), row.id, row.version).first<number>("draft_version");
  if (next === null) throw new Fatal(CHANGED);
  return next;
}

/** Suggests a new version of one scene. Nothing changes until the person saves it. */
export async function rewrite(env: Env, id: string, body: Record<string, unknown>): Promise<{ narration: string; problems: string[] }> {
  const { row, draft } = await open(env, id, body.version), original = originalStoryLanguage(row.originalLanguage);
  if (row.language !== original) throw new Fatal("A translation can be corrected by hand, but not rewritten.");
  if (body.part !== "story") throw new Fatal("Only story scenes can be rewritten.");
  const x = sceneAt(draft, body.part, body.position), note = text(body.note, "The change you want", 500);
  const narration = text(body.narration, "The narration", LIMITS.narrationCharsPerScene), i = (body.position as number) - 1;
  const { studio } = pipelineDeps(env, id);
  const answer = await studio.llm(sceneRequest({ author: row.author, bookTitle: row.book, language: row.language, variant: row.variant },
    { title: x.title, passage: x.source, before: x.before, notes: x.notes, people: draft.people, first: i === 0, last: i === draft.parts.story.length - 1 }, { narration, note }),
    t => { if (!t.trim()) throw new Error("The model wrote nothing"); });
  return { narration: answer.trim().slice(0, LIMITS.narrationCharsPerScene), problems: recheck(row, "story", answer.trim(), x) };
}

/** Has the two other models compare a saved scene with the book, or a translation with its original, and keeps what they find. */
export async function compare(env: Env, id: string, body: Record<string, unknown>): Promise<Review> {
  const { row, draft } = await open(env, id, body.version);
  if (body.part !== "story") throw new Fatal("Only story scenes can be compared.");
  const x = sceneAt(draft, body.part, body.position), { studio } = pipelineDeps(env, id);
  const book = row.language === originalStoryLanguage(row.originalLanguage) ? await bookAround(env.DB, id, draft.parts.story.map(s => s.source), (body.position as number) - 1) : x.source;
  x.flags = await askPrism(studio, x.narration, await askSecond(studio, { book: relevant(book, x.narration), narration: x.narration }));
  return present(env, row, draft, await save(env, row, draft));
}

/** Accepts the text as it stands. Only now are pictures and voices made. */
export async function approve(env: Env, id: string, version: unknown): Promise<{ state: string }> {
  const { row, draft } = await open(env, id, version), stop = blockers(draft);
  if (stop.length) throw new Fatal(stop.join(" "));
  const found = await findBook(env.DB, row.bookId);
  if (!found || "rejected" in found) throw new Fatal("We may not use this book.");
  const done = await env.DB.prepare("UPDATE stories SET review = 'approved' WHERE id = ? AND draft_version = ? AND review = 'waiting' RETURNING id").bind(id, row.version).first();
  if (!done) throw new Fatal(CHANGED);
  return { state: (await startStory(env, row.bookId, row.language)).state };
}
