/** Shapes the API returns and the app reads. */
import type { BuyLinks } from "./links.ts";

export type Genre = { id: string; name: string };
/** Three drawings of the same person. mouth and eyes are ellipses in percent: centre x, centre y, half width, half height. */
export type Narrator = { closed: string; open: string; blink: string; mouth: Spot; eyes: Spot };
export type Spot = [number, number, number, number];
export type Book = {
  id: string;
  title: string;
  titleNative: string | null;
  description: string | null;
  originalLanguage: string;
  publishedYear: number | null;
  genre: Genre | null;
  author: { id: string; name: string; nameNative: string | null; birthYear: number | null; deathYear: number | null; narrator: Narrator | null };
  source: { url: string; license: string; freeSince: number };
  stories: { language: string; durationMs: number }[];
  buyLinks: BuyLinks;
};
/** genres and languages cover the whole library, not just the matches. */
export type Library = { books: Book[]; genres: Genre[]; languages: string[] };
export type ApiError = { error: { code: string; message: string } };
export type Health = { ok: boolean; providerMode: string };

export type Part = "story" | "teaser";
export type ManifestScene = {
  title: string;
  image: string;
  audio: string;
  durationMs: number;
  subtitles: { text: string; startMs: number; endMs: number }[];
};
/** quote is copied from the book, in the book's language. */
export type Flashcard = { question: string; answer: string; reasoning: string; quote: string; quoteTranslated: string | null };
/** Everything the player needs. image and audio are keys under /api/files/. */
export type Manifest = {
  version: 1;
  bookId: string;
  language: string;
  title: string;
  /** True when made with mock providers. */
  sample: boolean;
  author: { name: string; nameNative: string | null };
  narratorLabel: string;
  parts: Record<Part, ManifestScene[]>;
  /** The language quotes are in. */
  original: string;
  /** Empty when no card passed its checks. */
  cards: Flashcard[];
};

/** What a visitor can do with one language of a book. */
export type StoryState = "ready" | "making" | "failed" | "can-make" | "unavailable";
export type StoryLanguage = { language: string; state: StoryState; durationMs: number | null };
/** sample: made-up providers, so only the hand-written languages exist. */
export type BookDetails = { book: Book; languages: StoryLanguage[]; sample: boolean };

export type Step = "waiting" | "reading" | "writing" | "drawing" | "translating" | "cards" | "recording" | "finishing";
export type Progress = {
  state: StoryState;
  /** Set while the original is being made first. */
  original: string | null;
  step: Step;
  percent: number;
  /** When a used-up daily limit resets, or null. */
  resumesAt: string | null;
  reason: string | null;
  /** Whether this visitor may start it, or start it again. */
  canStart: boolean;
};

/** Every answer is optional, but at least one is given. */
export type Feedback = { stars: number | null; wantsToRead: "yes" | "maybe" | "no" | null; comment: string | null };
export type AdminReport = {
  rows: {
    book: string; language: string; answers: number; rated: number; stars: number | null;
    yes: number; maybe: number; no: number; amazon: number; flipkart: number; free: number;
  }[];
  comments: { book: string; language: string; stars: number | null; comment: string; at: string }[];
};

/** A book found on Wikidata. bookId is set when it is already in the library. */
export type Candidate = { id: string; title: string; titleNative: string | null; author: string; year: number | null; bookId: string | null };
export type RequestStatus = "queued" | "checking" | "writing" | "illustrating" | "narrating" | "delayed" | "ready" | "failed";
export type BookRequest = {
  id: string; bookId: string; title: string; author: string; language: string; status: RequestStatus;
  percent: number | null; resumesAt: string | null; reason: string | null; at: string;
};
export type Notification = { id: string; message: string; at: string; read: boolean; ready: boolean; bookId: string; language: string };
/** Public keys only. */
export type Config = { sample: boolean; turnstileKey: string | null; pushKey: string | null };
