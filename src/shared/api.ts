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

/** A trailer that can be played. dubbedFrom: the language it was spoken in first, null if it is the book's own. */
export type Trailer = {
  book: Book; language: string; sample: boolean; dubbedFrom: string | null; narratorLabel: string;
  audio: string; durationMs: number; subtitles: ManifestScene["subtitles"]; pictures: { image: string; startMs: number }[];
  /** Every language this trailer can be played in. */
  languages: string[];
};

/** unavailable: not made, and nobody can start it now. */
export type PlanState = "ready" | "making" | "can-make" | "unavailable";
export type PlanOptions = { chapters: number; options: { days: number; state: PlanState }[] };
/** label is the chapter's name in its source. minutes is a rough guess, null if the length isn't known. */
export type PlanDay = { chapters: { label: string; url: string }[]; minutes: number | null; question: string | null };
export type PlanAnswer = { state: "ready"; plan: { days: PlanDay[] } } | { state: "making" } | { state: "failed"; canStart: boolean };

/** ending: an imagined one, always shown as such. */
export type ChatKind = "say" | "ending";
/** guess: nothing in the author's own writings settles it. leftOut: how many sentences were held back because they couldn't be shown to be true. */
export type ChatMessage = { id: number; who: "reader" | "author"; kind: ChatKind; language: string; text: string; guess: boolean; leftOut: number };
export type ChatSummary = { id: string; language: string; at: string; first: string };
/** left: what this person may still do today. questions: from the book's own flashcards, by language. */
export type ChatOffer = { book: Book; languages: string[]; sample: boolean; left: { messages: number; voices: number }; questions: Record<string, string[]>; chats: ChatSummary[] };
export type Chat = { id: string; bookId: string; language: string; messages: ChatMessage[] };
/** One line of an answer while it is being written. removed: the whole answer was taken back. */
export type ChatLine = { kind: ChatKind } | { text: string } | { leftOut: number } | { removed: true } | { done: { reader: ChatMessage; author: ChatMessage }; left: ChatOffer["left"] } | { failed: string };
export type ChatVoice = { audio: string; durationMs: number };

/** A line about how an author speaks or thinks. quote is copied from passage. */
export type ProfileItem = { kind: "voice" | "theme" | "value" | "view"; text: string; quote: string; place: string; url: string };
export type Profile = { authorId: string; author: string; state: ReviewState; version: number; items: ProfileItem[] };
export type ProfileList = { profiles: Pick<Profile, "authorId" | "author" | "state">[] };

/** The longest a conversation can be. */
export type TalkOffer = { minutes: number };
/** line: a single-use address, or null for a sample conversation. */
export type TalkCall = { id: string; line: { url: string; reference: string } | null };

/** What a visitor can do with one language of a book. */
export type StoryState = "ready" | "making" | "failed" | "can-make" | "unavailable";
export type StoryLanguage = { language: string; state: StoryState; durationMs: number | null };
/** sample: made-up providers, so only the hand-written languages exist. */
export type BookDetails = { book: Book; languages: StoryLanguage[]; sample: boolean; /** The languages it has a trailer in. */ trailers: string[] };

export type Step = "waiting" | "reading" | "writing" | "checking" | "drawing" | "translating" | "cards" | "recording" | "finishing";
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

/** A scene as text, before it is drawn and recorded. */
export type DraftScene = {
  title: string; narration: string;
  /** What the picture shows, in English. null when the picture exists already. */
  visual: string | null;
  /** Key of a finished picture, or the scene whose picture is used, counting from 1. */
  image: string | null; imageFromScene: number | null;
  /** The text it was written from: the book's, or for a translation the original's. */
  source: string; before: string; notes: string[];
  problems: string[];
  /** What other models found when they compared it with source. They can be wrong. Missing: not compared since it last changed. */
  flags?: string[];
  /** source was read from a picture of the page, and no person has checked it. */
  scanned?: boolean;
};
export type Draft = { title: string; originalTitle: string | null;
  /** For the pictures and for rewriting. */
  setting: string; people: string[];
  parts: Record<Part, DraftScene[]>; cards: Flashcard[] };
export type ReviewState = "waiting" | "approved";
export type ReviewItem = { id: string; bookId: string; book: string; language: string; state: ReviewState };
/** voiceInr: what recording this text costs at most. canRewrite: only text written from the book, not translations. */
export type Review = ReviewItem & { author: string; version: number; draft: Draft; original: string; canRewrite: boolean; chars: number; maxChars: number; voiceInr: number; blockers: string[]; sample: boolean };
/** One change to a draft. */
export type DraftChange =
  | { title: string }
  | { part: Part; position: number; title: string; narration: string; visual?: string }
  | { card: number; remove: true }
  | { card: number; question: string; answer: string; reasoning: string; quoteTranslated?: string };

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
/** admin: may open the admin pages. */
export type Account = { email: string; name: string | null; by: "google" | "password"; admin: boolean };
/** signIn: "sample" is a pretend account instead of Google, null means neither. password: whether email and password work here. */
export type AccountState = { signIn: "google" | "sample" | null; password: boolean; account: Account | null };
