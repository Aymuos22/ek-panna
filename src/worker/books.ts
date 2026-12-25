import type { Book } from "../shared/api.ts";

type Row = Record<
  "id" | "title" | "original_language" | "text_source_url" | "text_license" | "author_id" | "author_name" | "stories", string
> & Record<"title_native" | "description" | "genre" | "author_native", string | null>
  & Record<"published_year" | "birth_year" | "death_year", number | null>;

const SELECT = `SELECT b.id, b.title, b.title_native, b.description, b.original_language, b.published_year,
    b.text_source_url, b.text_license, g.name AS genre,
    a.id AS author_id, a.name AS author_name, a.name_native AS author_native, a.birth_year, a.death_year,
    (SELECT json_group_array(json_object('language', language, 'durationMs', duration_ms))
      FROM stories WHERE book_id = b.id AND status = 'ready') AS stories
  FROM books b JOIN authors a ON a.id = b.author_id LEFT JOIN genres g ON g.id = b.genre_id`;

const toBook = (r: Row): Book => ({
  id: r.id,
  title: r.title,
  titleNative: r.title_native,
  description: r.description,
  originalLanguage: r.original_language,
  publishedYear: r.published_year,
  genre: r.genre,
  author: { id: r.author_id, name: r.author_name, nameNative: r.author_native, birthYear: r.birth_year, deathYear: r.death_year },
  source: { url: r.text_source_url, license: r.text_license },
  stories: JSON.parse(r.stories),
});

export async function listBooks(db: D1Database): Promise<Book[]> {
  const { results } = await db.prepare(`${SELECT} ORDER BY b.title LIMIT 100`).all<Row>();
  return results.map(toBook);
}
export async function getBook(db: D1Database, id: string): Promise<Book | null> {
  const row = await db.prepare(`${SELECT} WHERE b.id = ?`).bind(id).first<Row>();
  return row && toBook(row);
}
