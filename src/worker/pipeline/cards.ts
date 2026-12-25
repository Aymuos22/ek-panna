import type { Flashcard } from "../../shared/api.ts";
import { LIMITS } from "../config.ts";
import { Paused } from "./errors.ts";
import type { RunUnit } from "./jobs.ts";
import { findQuotes } from "../quotes.ts";
import { quotedIn } from "./draft.ts";
import { type Event, RULES, SCHEMA, type StoryContext, parse } from "./story.ts";
import type { Studio } from "./studio.ts";

export type DraftCard = { question: string; answer: string; reasoning: string; quote: string; eventIds: string[] };

/** Words that credit a reading to someone. We store no critics' sources, so no card may do that. */
export const CREDITS = /\b(critics?|scholars?|reviewers?|academics?|according to)\b|आलोचक|समीक्षक|विद्वान|के अनुसार|সমালোচক|পণ্ডিত|গবেষক/iu;
const size = (c: DraftCard) => c.question.length + c.answer.length + c.reasoning.length + c.quote.length;

/** Checks one card without a model. Returns the problems found. */
export function checkCard(card: DraftCard & { attributedTo?: string; sourceUrl?: string }, events: Event[], inBook: (quote: string) => boolean): string[] {
  const problems: string[] = [], text = [card.question, card.answer, card.reasoning].join("\n");
  if (![card.question, card.answer, card.reasoning].every(x => x?.trim())) problems.push("a side is empty");
  if (size(card) > LIMITS.cardChars) problems.push(`longer than ${LIMITS.cardChars} characters`);
  if (/\be\d+\b/.test(text)) problems.push("names a scene by its id, which the listener never sees");
  if (!card.eventIds.length || !card.eventIds.every(id => events.some(e => e.id === id))) problems.push("cites no known event");
  if (!inBook(card.quote)) problems.push("its quote is not in the book");
  for (const quote of quotedIn(text)) if (!inBook(quote)) problems.push("quotes words that are not in the book");
  if (card.attributedTo || card.sourceUrl || CREDITS.test(text)) problems.push("credits a reading to someone without a stored source");
  return problems;
}

/** Cards are an extra: whatever goes wrong here, the story goes on without them. Only a used-up quota stops the run. */
export async function optional<T>(work: () => Promise<T>, otherwise: T): Promise<T> {
  try { return await work(); } catch (e) { if (e instanceof Paused) throw e; return otherwise; }
}

/** Keeps the cards that pass every check, and asks once more if too few do. told: the scenes as they were written, each with a line from the book. */
export async function makeCards(story: StoryContext, { told, events }: { told: Event[]; events: Event[] }, { db, studio, run }: { db: D1Database; studio: Studio; run: RunUnit }): Promise<Flashcard[]> {
  let problems: string[] = [];
  for (const round of [1, 2]) {
    const drafts = await run(`cards:${round}`, async () => parse<{ cards: DraftCard[] }>(await studio.llm({
      variant: story.variant,
      task: "cards", system: RULES, jsonSchema: SCHEMA.cards, maxTokens: 3_000,
      prompt: `Write ${LIMITS.cardsPerStory} flashcards in language ${story.language} for someone who has just heard this story. Each question asks why someone acts as they do, or what something in the story stands for: never just what happens. The answer gives that reading as one possible view, the reasoning explains it from the cited scenes, whose ids go in 'eventIds' and nowhere else, and 'quote' copies one supporting quote exactly. Name no critic, scholar or source. At most ${LIMITS.cardChars} characters per card.${problems.length ? `\nCorrect these problems: ${JSON.stringify(problems)}` : ""}\n\n${JSON.stringify(told)}`,
    })).cards.slice(0, LIMITS.cardsPerStory));
    const failed = await run(`cardcheck:${round}`, async () => {
      const quotes = await findQuotes(db, story.storyId, drafts.flatMap(c => [c.quote, ...quotedIn([c.question, c.answer, c.reasoning].join("\n"))]));
      const found = drafts.flatMap((c, i) => checkCard(c, events, q => quotes.has(q)).map(problem => ({ card: i + 1, problem })));
      const r = parse<{ problems: { card: number; problem: string }[] }>(await studio.llm({
        task: "cardcheck", system: RULES, jsonSchema: SCHEMA.cardcheck, maxTokens: 2_000,
        prompt: `List every card whose answer or reasoning the scenes do not support, by card number from 1. Return an empty list if there are none.\n\n${JSON.stringify({ scenes: told, cards: drafts })}`,
      }));
      return [...found, ...r.problems];
    });
    const good = drafts.filter((_, i) => !failed.some(p => p.card === i + 1));
    if (good.length >= LIMITS.minCards) return good.map(({ question, answer, reasoning, quote }) => ({ question, answer, reasoning, quote, quoteTranslated: null }));
    problems = failed.map(p => `card ${p.card}: ${p.problem}`);
  }
  return [];
}
