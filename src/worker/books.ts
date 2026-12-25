import type { Book, Library } from "../shared/api.ts";
import { matches } from "../shared/search.ts";
import { type Rights, checkRights } from "./rights.ts";

type Row = Record<
  "id" | "title" | "aliases" | "original_language" | "text_language" | "text_source_url" | "text_license"
  | "author_id" | "author_name" | "author_aliases" | "stories", string
> & Record<"title_native" | "narrator" | "buy_links" | "description" | "genre_id" | "genre" | "author_native" | "translator", string | null>
  & Record<"published_year" | "birth_year" | "death_year" | "translator_death_year", number | null>;

const SELECT = `SELECT b.id, b.title, b.title_native, b.aliases, b.description, b.original_language, b.published_year,
    b.text_language, b.text_source_url, b.text_license, b.translator, b.translator_death_year, b.buy_links, b.genre_id, g.name AS genre,
    a.id AS author_id, a.name AS author_name, a.name_native AS author_native, a.aliases AS author_aliases, a.birth_year, a.death_year, a.narrator,
    (SELECT json_group_array(json_object('language', language, 'durationMs', duration_ms))
      FROM stories WHERE book_id = b.id AND status = 'ready') AS stories
  FROM books b JOIN authors a ON a.id = b.author_id LEFT JOIN genres g ON g.id = b.genre_id`;

const rightsOf = (r: Row): Rights => checkRights({
  originalLanguage: r.original_language, textLanguage: r.text_language, publishedYear: r.published_year,
  authorDeathYear: r.death_year, translator: r.translator, translatorDeathYear: r.translator_death_year,
});
const toBook = (r: Row, freeSince: number): Book => ({
  id: r.id,
  title: r.title,
  titleNative: r.title_native,
  description: r.description,
  originalLanguage: r.original_language,
  publishedYear: r.published_year,
  genre: r.genre_id && r.genre ? { id: r.genre_id, name: r.genre } : null,
  author: { id: r.author_id, name: r.author_name, nameNative: r.author_native, birthYear: r.birth_year, deathYear: r.death_year, narrator: r.narrator ? JSON.parse(r.narrator) : null },
  source: { url: r.text_source_url, license: r.text_license, freeSince },
  stories: JSON.parse(r.stories),
  buyLinks: r.buy_links ? JSON.parse(r.buy_links) : {},
});

/** The rights check runs on every read, so a row added by any other route still never appears. */
export async function listBooks(db: D1Database, { q = "", genre = "", language = "" } = {}): Promise<Library> {
  const { results } = await db.prepare(`${SELECT} WHERE b.requested = 0 OR EXISTS (SELECT 1 FROM stories WHERE book_id = b.id AND status = 'ready') ORDER BY b.title LIMIT 500`).all<Row>();
  const cleared = results.flatMap(row => {
    const rights = rightsOf(row);
    return rights.allowed ? [{ row, book: toBook(row, rights.freeSince) }] : [];
  });
  const genres = new Map(cleared.flatMap(({ book }) => (book.genre ? [[book.genre.id, book.genre] as const] : [])));
  return {
    books: cleared.filter(({ row: r, book: b }) =>
      (!genre || b.genre?.id === genre) && (!language || b.originalLanguage === language)
      && matches(q, [r.title, r.title_native, r.aliases, r.author_name, r.author_native, r.author_aliases])).map(x => x.book),
    genres: [...genres.values()].sort((a, b) => a.name.localeCompare(b.name)),
    languages: [...new Set(cleared.map(x => x.book.originalLanguage))].sort(),
  };
}

export async function findBook(db: D1Database, id: string): Promise<{ book: Book } | { rejected: string[] } | null> {
  const row = await db.prepare(`${SELECT} WHERE b.id = ?`).bind(id).first<Row>();
  if (!row) return null;
  const rights = rightsOf(row);
  return rights.allowed ? { book: toBook(row, rights.freeSince) } : { rejected: rights.reasons };
}
