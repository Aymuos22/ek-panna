import type { DraftScene, Flashcard, Manifest, Part } from "../../shared/api.ts";
import { findLanguage, languageName } from "../../shared/languages.ts";
import { LIMITS } from "../config.ts";
import type { Gender } from "../voices.ts";
import { optional } from "./cards.ts";
import { checkNarration, saveDraft } from "./draft.ts";
import { Fatal, Rejected } from "./errors.ts";
import { type Deps, type StoryContext, comparer, publish } from "./story.ts";
import { chunk, letters } from "./text.ts";
import type { Studio } from "./studio.ts";

/** Numbers written in digits of any Indian script, without separators. */
const numbers = (text: string): string[] =>
  (text.replace(/\p{Nd}/gu, d => { const c = d.codePointAt(0)!; return String(c < 128 ? c - 48 : (c & 15) - 6); })
    .replace(/(?<=\d),(?=\d)/g, "").match(/\d+/g) ?? []).sort();

/** Checks that need no model. Returns the problems found. */
export function checkTranslation(source: string, translated: string, to: string): string[] {
  if (!letters(translated)) return ["the translation is empty"];
  const problems: string[] = [];
  const all: string[] = translated.match(/\p{L}/gu) ?? [], right = new RegExp(`\\p{Script=${findLanguage(to)!.script}}`, "u");
  if (all.filter(l => right.test(l)).length < all.length * 0.7) problems.push(`not written in ${languageName(to)}`);
  // Hindi and Marathi share a script, so an untranslated answer needs its own check.
  if (letters(source) > 20 && source.trim() === translated.trim()) problems.push("not translated");
  const ratio = letters(translated) / letters(source);
  // A short title can fairly double or halve, so only whole sentences are measured.
  if (letters(source) >= 25 && (ratio < 0.4 || ratio > 3)) problems.push(ratio < 1 ? "part of the text is missing" : "far longer than the original");
  const kept = numbers(translated);
  for (const n of numbers(source)) {
    const at = kept.indexOf(n);
    if (at < 0) problems.push(`the number ${n} is missing`); else kept.splice(at, 1);
  }
  return problems;
}

/** Each piece gets one retry in a plainer style. */
async function translateText(studio: Studio, text: string, story: { from: string; to: string; speakerGender: Gender }): Promise<string> {
  const pieces: string[] = [];
  for (const piece of chunk(text, LIMITS.translateChars).map(p => p.trim()).filter(Boolean)) {
    const ask = (mode: "classic-colloquial" | "formal") => studio.translate({ text: piece, ...story, mode }, x => checkTranslation(piece, x, story.to));
    pieces.push(await ask("classic-colloquial").catch(e => { if (e instanceof Rejected) return ask("formal"); throw e; }));
  }
  return pieces.join(" ");
}

/** A scene of the finished original. image is a key in file storage. */
type Line = { title: string; narration: string; image: string };
type Master = { title: string; parts: Record<Part, Line[]>; cards: Flashcard[] };

/** Retells a finished story in another language. The script and the pictures are never made again. */
export async function translateStory(story: StoryContext, deps: Deps): Promise<Manifest | null> {
  if (!story.approved) await writeTranslation(story, deps);
  return story.review && !story.approved ? null : publish(story, deps);
}

async function writeTranslation(story: StoryContext, deps: Deps) {
  const { db, run, studio } = deps, from = story.original;
  const master = await run("master", async (): Promise<Master> => {
    const id = `${story.bookId}-${from}`;
    const title = await db.prepare("SELECT title FROM stories WHERE id = ? AND status = 'ready'").bind(id).first<string>("title");
    const { results } = await db.prepare("SELECT part, title, narration, image_key AS image FROM scenes WHERE story_id = ? ORDER BY part, position").bind(id).all<Line & { part: Part }>();
    const of = (part: Part) => results.filter(r => r.part === part).map(({ title, narration, image }) => ({ title, narration, image }));
    if (!title || !of("story").length || !of("teaser").length) throw new Fatal(`The ${languageName(from)} original isn't finished`);
    const cards = await db.prepare("SELECT question, answer, reasoning, quote, quote_translated AS quoteTranslated FROM flashcards WHERE story_id = ? ORDER BY position").bind(id).all<Flashcard>();
    return { title, parts: { story: of("story"), teaser: of("teaser") }, cards: cards.results };
  });

  const options = { from, to: story.language, speakerGender: story.gender };
  const translate = async (what: string, texts: string[]) => {
    try {
      const done: string[] = [];
      for (const t of texts) done.push(await translateText(studio, t, options));
      return done;
    } catch (e) {
      throw e instanceof Rejected ? new Fatal(`The ${languageName(story.language)} translation of ${what} failed twice: ${e.message}`) : e;
    }
  };
  const [title] = await run("translate:title", () => translate("the title", [master.title]));
  const parts: Record<Part, DraftScene[]> = { story: [], teaser: [] }, compare = comparer(deps);
  for (const part of ["story", "teaser"] as const) {
    for (const [i, line] of master.parts[part].entries()) {
      const [heading, narration] = await run(`translate:${part}:${i + 1}`, async () => {
        const texts = await translate(`${part === "story" ? "scene" : "teaser"} ${i + 1}`, [line.title, line.narration]);
        if (texts[1]!.length > LIMITS.narrationCharsPerScene) throw new Fatal(`The translation of ${part} ${i + 1} is too long to narrate`);
        return texts;
      });
      const scene: DraftScene = {
        title: heading!, narration: narration!, visual: null, image: line.image, imageFromScene: null, source: line.narration, before: "", notes: [],
        problems: checkNarration(narration!, null, story.language, LIMITS.narrationCharsPerScene),
      };
      parts[part].push(part === "story" ? { ...scene, ...(await compare(i + 1, scene.narration, async () => scene.source)) } : scene);
    }
  }
  const cards: Flashcard[] = [];
  for (const [i, c] of master.cards.entries()) {
    const card = await optional(() => run(`translate:card:${i + 1}`, async (): Promise<Flashcard> => {
      const [question, answer, reasoning, quoteTranslated] = await translate(`card ${i + 1}`, [c.question, c.answer, c.reasoning, c.quote]);
      return { question: question!, answer: answer!, reasoning: reasoning!, quote: c.quote, quoteTranslated: quoteTranslated! };
    }), null);
    if (card) cards.push(card);
  }
  await run("draft", () => saveDraft(db, story.storyId, { title: title!, originalTitle: master.title, setting: "", people: [], parts, cards }));
}
