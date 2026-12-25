import { isShopLink } from "../src/shared/links.ts";
import { type Rights, checkRights } from "../src/worker/rights.ts";
import { AUTHORS, BOOKS, type CatalogAuthor, type CatalogBook, GENRES } from "./books.ts";
import sources from "./sources.json" with { type: "json" };

type Value = string | number | null | undefined;
const sql = (v: Value) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${v.replaceAll("'", "''")}'`);
function upsert(table: string, row: Record<string, Value>) {
  const cols = Object.keys(row);
  return `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${Object.values(row).map(sql).join(", ")}) ON CONFLICT (id) DO UPDATE SET ${cols.filter(c => c !== "id").map(c => `${c} = excluded.${c}`).join(", ")}`;
}

export function rightsOf(book: CatalogBook, author: CatalogAuthor, now?: Date): Rights {
  return checkRights({ ...book, authorDeathYear: author.deathYear }, now);
}

/** SQL for the whole catalogue. Throws if any book fails the rights check, so none can be added. */
export function seedStatements(books = BOOKS, authors = AUTHORS, now?: Date): string[] {
  const byId = new Map(authors.map(a => [a.id, a]));
  for (const b of books) {
    const author = byId.get(b.authorId);
    if (!author) throw new Error(`${b.title}: unknown author`);
    const rights = rightsOf(b, author, now);
    if (!rights.allowed) throw new Error(`${b.title} cannot be added. ${rights.reasons.join(" ")}`);
    for (const shops of Object.values(b.buyLinks ?? {}))
      for (const [shop, url] of Object.entries(shops)) if (!isShopLink(shop as "amazon", url)) throw new Error(`${b.title}: ${url} is not an allowed ${shop} link`);
  }
  return [
    ...Object.entries(GENRES).map(([id, name]) => upsert("genres", { id, name })),
    ...authors.map(a => upsert("authors", {
      id: a.id, name: a.name, name_native: a.nameNative, aliases: a.aliases, birth_year: a.birthYear, death_year: a.deathYear,
      death_source_url: a.deathSourceUrl, portrait_source_url: a.portraitSourceUrl, portrait_license: a.portraitLicense, voice: a.voice, narrator_gender: a.narratorGender,
      wikidata_id: a.deathSourceUrl.split("/").at(-1),
    })),
    ...books.map(b => {
      const size = (sources as Record<string, { chapters: number; chars: number }>)[b.id];
      return upsert("books", {
        id: b.id, wikidata_id: b.wikidataId, requested: 0, author_id: b.authorId, genre_id: b.genreId, title: b.title, title_native: b.titleNative, aliases: b.aliases,
        description: b.description, original_language: b.originalLanguage, published_year: b.publishedYear,
        text_language: b.textLanguage, text_source_url: b.textSourceUrl, text_license: b.textLicense,
        translator: b.translator, translator_death_year: b.translatorDeathYear, text_chapters: size?.chapters, text_chars: size?.chars,
        buy_links: b.buyLinks && JSON.stringify(b.buyLinks),
      });
    }),
  ];
}
