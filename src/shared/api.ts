/** Shapes the API returns and the app reads. */
export type Book = {
  id: string;
  title: string;
  titleNative: string | null;
  description: string | null;
  originalLanguage: string;
  publishedYear: number | null;
  genre: string | null;
  author: { id: string; name: string; nameNative: string | null; birthYear: number | null; deathYear: number | null };
  source: { url: string; license: string };
  stories: { language: string; durationMs: number }[];
};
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
