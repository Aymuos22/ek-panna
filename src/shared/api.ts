/** Shapes the API returns and the app reads. */
export type Genre = { id: string; name: string };
export type Book = {
  id: string;
  title: string;
  titleNative: string | null;
  description: string | null;
  originalLanguage: string;
  publishedYear: number | null;
  genre: Genre | null;
  author: { id: string; name: string; nameNative: string | null; birthYear: number | null; deathYear: number | null };
  source: { url: string; license: string; freeSince: number };
  stories: { language: string; durationMs: number }[];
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
};

/** What a visitor can do with one language of a book. */
export type StoryState = "ready" | "making" | "failed" | "can-make" | "unavailable";
export type StoryLanguage = { language: string; state: StoryState; durationMs: number | null };
/** sample: made-up providers, so only the hand-written languages exist. */
export type BookDetails = { book: Book; languages: StoryLanguage[]; sample: boolean };

export type Step = "waiting" | "reading" | "writing" | "drawing" | "translating" | "recording" | "finishing";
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
