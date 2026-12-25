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
};
export type ApiError = { error: { code: string; message: string } };
export type Health = { ok: boolean; providerMode: string };
