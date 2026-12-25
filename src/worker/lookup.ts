import { env } from "cloudflare:workers";
import type { Candidate } from "../shared/api.ts";
import { LANGUAGES, type LanguageCode, languageName } from "../shared/languages.ts";
import { matches } from "../shared/search.ts";
import { type Rights, checkRights } from "./rights.ts";
import type { Gender } from "./voices.ts";

/** Facts about a requested book come from Wikidata and its text from Wikisource. No model is involved. */
export type Get = (url: string) => Promise<any>;
/** Wikimedia allows 10 requests a minute to a client without a contact address and 200 to one with it. SITE_URL is set at launch. */
export const client = () => { const site = (env as { SITE_URL?: string }).SITE_URL; return `public-domain-book-reader/1.0${site ? ` (${site})` : ""}`; };
export const wikiGet: Get = async url => {
  const ask = () => fetch(url, { headers: { "user-agent": client() }, signal: AbortSignal.timeout(15_000) });
  let r = await ask();
  if (r.status === 429 || r.status === 503) { // busy: wait as long as they ask, once
    const wait = Number(r.headers.get("retry-after")) || 5;
    if (wait <= 8) { await new Promise(done => setTimeout(done, wait * 1_000)); r = await ask(); }
  }
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  const body = await r.json<any>();
  if (body.error) throw new Error(`${new URL(url).host}: ${body.error.code}`);
  return body;
};
const api = (host: string, params: Record<string, string>) => `https://${host}/w/api.php?${new URLSearchParams({ ...params, format: "json" })}`;

const SPOKEN: Record<string, LanguageCode> = {
  Q1568: "hi-IN", Q9610: "bn-IN", Q1860: "en-IN", Q5137: "gu-IN", Q33673: "kn-IN", Q36236: "ml-IN", Q1571: "mr-IN", Q33810: "od-IN", Q58635: "pa-IN", Q5885: "ta-IN", Q8097: "te-IN",
};
/** Literary work, novel, book, written work, novella, short story. */
const WORKS = new Set(["Q7725634", "Q8261", "Q571", "Q47461344", "Q149537", "Q49084"]);
const wiki = (code: string) => { const l = code.split("-")[0]!; return l === "od" ? "or" : l; };
const ALL = LANGUAGES.map(l => wiki(l.code)).join("|") + "|mul"; // "mul" holds names that are the same in every language

type Entity = {
  id: string; labels?: Record<string, { value: string }>; aliases?: Record<string, { value: string }[]>; descriptions?: Record<string, { value: string }>;
  sitelinks?: Record<string, { title: string }>; claims?: Record<string, { rank: string; mainsnak: { snaktype: string; datavalue?: { value: any } } }[]>;
};
/** Statements Wikidata itself marks as wrong are skipped. A statement saying "unknown" counts as null. */
const values = (e: Entity, property: string) => (e.claims?.[property] ?? []).filter(c => c.rank !== "deprecated").map(c => c.mainsnak.datavalue?.value ?? null);
const items = (e: Entity, property: string): (string | null)[] => values(e, property).map(v => v?.id ?? null);
/** The latest year given, or null if any date is missing or vaguer than a year. */
function latestYear(e: Entity, property: string): number | null {
  const years = values(e, property).map(v => (v && v.precision >= 9 ? Number(/^([+-]\d+)/.exec(v.time)?.[1]) : NaN));
  return years.length && years.every(Number.isInteger) ? Math.max(...years) : null;
}
const label = (e: Entity | undefined, code: string) => e?.labels?.[code]?.value ?? (code === "en" ? e?.labels?.mul?.value : undefined) ?? null;
const names = (e: Entity | undefined) => [...new Set([...Object.values(e?.labels ?? {}).map(l => l.value), ...Object.values(e?.aliases ?? {}).flat().map(a => a.value)])];

async function entities(get: Get, ids: string[], props: string): Promise<Record<string, Entity>> {
  return ids.length ? (await get(api("www.wikidata.org", { action: "wbgetentities", ids: ids.join("|"), props, languages: ALL }))).entities : {};
}

export async function searchBooks(get: Get, title: string, author: string): Promise<Omit<Candidate, "bookId">[]> {
  const typed = LANGUAGES.find(l => l.script !== "Latin" && new RegExp(`\\p{Script=${l.script}}`, "u").test(title));
  const found = (await get(api("www.wikidata.org", { action: "wbsearchentities", search: title, language: typed ? wiki(typed.code) : "en", uselang: "en", type: "item", limit: "15" }))).search as { id: string }[];
  const works = Object.values(await entities(get, found.map(f => f.id), "claims|labels|descriptions")).filter(e => items(e, "P31").some(t => t && WORKS.has(t)) && items(e, "P50")[0]);
  const people = await entities(get, [...new Set(works.map(w => items(w, "P50")[0]!))], "labels|aliases");
  const list = works.map(w => {
    const person = people[items(w, "P50")[0]!], code = SPOKEN[items(w, "P407")[0] ?? ""];
    return {
      candidate: {
        id: w.id, title: label(w, "en") ?? Object.values(w.labels ?? {})[0]?.value ?? title, titleNative: code ? label(w, wiki(code)) : null,
        author: label(person, "en") ?? names(person)[0] ?? "Unknown author", year: latestYear(w, "P577"),
      },
      fits: !author || matches(author, names(person)),
    };
  });
  // Spellings of a name vary, so a mismatch moves a book down instead of hiding it.
  return list.sort((a, b) => Number(b.fits) - Number(a.fits)).slice(0, 6).map(x => x.candidate);
}

export type Facts = {
  id: string; title: string; titleNative: string | null; aliases: string[]; description: string | null; language: LanguageCode; publishedYear: number;
  rights: Extract<Rights, { allowed: true }>;
  author: { id: string; name: string; nameNative: string | null; aliases: string[]; birthYear: number | null; deathYear: number; gender: Gender };
  source: { host: string; pages: string[] };
};
export type Verdict = { ok: true; facts: Facts } | { ok: false; reasons: string[] };
const no = (...reasons: string[]): Verdict => ({ ok: false, reasons });

/** Every check that can be made before spending anything. Missing or conflicting facts mean no. */
export async function checkBook(get: Get, id: string, now?: Date): Promise<Verdict> {
  const work = (await entities(get, [id], "claims|labels|aliases|descriptions|sitelinks"))[id];
  if (!work?.claims || !items(work, "P31").some(t => t && WORKS.has(t))) return no("We couldn't find that book on Wikidata.");
  const authors = items(work, "P50"), languages = [...new Set(items(work, "P407"))];
  if (authors.length !== 1 || !authors[0]) return no("We can only tell books with one known author.");
  const person = (await entities(get, [authors[0]], "claims|labels|aliases"))[authors[0]]!;
  if (!person.claims?.P570?.length) return no("We found no record of the author's death, so this book is probably still in copyright.");
  if (languages.length !== 1) return no("Wikidata doesn't say clearly which language this was first written in.");
  const language = SPOKEN[languages[0] ?? ""];
  if (!language) return no("We only tell books first written in English or one of our Indian languages.");

  const deathYear = latestYear(person, "P570"), publishedYear = latestYear(work, "P577");
  const rights = checkRights({ originalLanguage: language, textLanguage: language, authorDeathYear: deathYear, publishedYear }, now);
  if (!rights.allowed) return no(...rights.reasons);
  const gender = ({ Q6581097: "male", Q6581072: "female", Q2449503: "male", Q1052281: "female" } as Record<string, Gender>)[items(person, "P21")[0] ?? ""];
  if (!gender) return no("We don't know enough about the author to choose a voice, so a person has to set this up.");

  const code = wiki(language), native = language === "en-IN" ? null : label(work, code);
  const root = work.sitelinks?.[`${code}wikisource`]?.title ?? native ?? label(work, "en");
  const text = root ? await findText(get, `${code}.wikisource.org`, root, names(person)) : null;
  if (!text) return no(`We couldn't find this book's full text on ${languageName(language)} Wikisource.`);
  if ("problem" in text) return no(text.problem);
  const name = label(person, "en") ?? names(person)[0]!;
  return {
    ok: true,
    facts: {
      id, title: label(work, "en") ?? root!, titleNative: native, aliases: names(work), description: work.descriptions?.en?.value ?? null, language, publishedYear: publishedYear!, rights,
      author: { id: person.id, name, nameNative: language === "en-IN" ? null : label(person, code), aliases: names(person), birthYear: latestYear(person, "P569"), deathYear: deathYear!, gender },
      source: { host: `${code}.wikisource.org`, pages: text.pages },
    },
  };
}

const INCOMPLETE = "We found this book on Wikisource, but some of its chapters seem to be missing.";
const plain = (s: string) => s.replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

/** Lists a book's pages in reading order. How well each is proofread is checked when it is read, still before any spending. */
async function findText(get: Get, host: string, root: string, authorNames: string[]): Promise<{ pages: string[] } | { problem: string } | null> {
  const html = async (page: string) => (await get(api(host, { action: "parse", page, prop: "text", redirects: "1" }))).parse.text["*"] as string;
  const listing = await get(api(host, { action: "query", titles: root, redirects: "1", list: "allpages", apprefix: `${root}/`, apfilterredir: "nonredirects", aplimit: "500" }));
  if (Object.values(listing.query.pages as Record<string, object>).some(p => "missing" in p)) return null;
  const index = await html(root);
  // Another book can share the title, so the page has to name the author.
  if (!authorNames.some(n => index.includes(n))) return { problem: "We found a book with this title on Wikisource, but couldn't confirm that it's by this author." };
  const chapters = (listing.query.allpages as { title: string }[]).map(p => p.title);
  const links = [...index.matchAll(/<a\b[^>]*>/g)].map(([tag]) => ({ title: plain(/title="([^"]*)"/.exec(tag)?.[1] ?? ""), missing: /class="[^"]*\bnew\b/.test(tag) }));
  const missing = (list: typeof links) => list.some(l => l.missing && l.title.startsWith(`${root}/`));
  if (missing(links)) return { problem: INCOMPLETE };
  if (!chapters.length) return { pages: [root] };

  const listed = [...new Set(links.map(l => l.title).filter(t => chapters.includes(t)))];
  if (listed.length === chapters.length) return { pages: listed };
  // Otherwise the chapters must be numbered 1, 2, 3... with no gap, and the last must not lead on to another.
  const numbered = chapters.map(title => {
    const digits = /^\D*?(\p{Nd}+)$/u.exec(title.slice(root.length + 1))?.[1];
    return { title, n: digits ? Number(digits.replace(/\p{Nd}/gu, d => { const c = d.codePointAt(0)!; return String(c < 128 ? c - 48 : (c & 15) - 6); })) : NaN };
  }).sort((a, b) => a.n - b.n);
  if (!numbered.every((c, i) => c.n === i + 1)) return { problem: INCOMPLETE };
  const last = [...(await html(numbered.at(-1)!.title)).matchAll(/<a\b[^>]*>/g)].map(([tag]) => ({ title: plain(/title="([^"]*)"/.exec(tag)?.[1] ?? ""), missing: /class="[^"]*\bnew\b/.test(tag) }));
  return missing(last) ? { problem: INCOMPLETE } : { pages: numbered.map(c => c.title) };
}

/** Asks once a day at most for the same thing. */
export async function remember<T>(db: D1Database, key: string, ask: () => Promise<T>): Promise<T> {
  const saved = await db.prepare("SELECT value FROM lookups WHERE key = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 day')").bind(key).first<string>("value");
  if (saved !== null) return JSON.parse(saved) as T;
  const value = await ask();
  await db.prepare("INSERT INTO lookups (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2, created_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')").bind(key, JSON.stringify(value)).run();
  return value;
}
