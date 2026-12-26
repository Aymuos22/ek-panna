// node scripts/fetch-author-works.ts [author...]
// Reads each author's essays or letters once, slowly, checks them, and writes them to public/texts/authors/ in short files. Free. Reruns use the saved copies.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AUTHORS } from "./../catalog/books.ts";
import { chunk } from "../src/worker/pipeline/text.ts";
import { AUTHOR_WORKS, cleanWikisource } from "../src/worker/sources.ts";

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function page(host: string, title: string): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`https://${host}/w/api.php?${new URLSearchParams({ action: "parse", page: title, prop: "text", format: "json", redirects: "1" })}`,
      { headers: { "user-agent": "public-domain-book-reader/1.0" }, signal: AbortSignal.timeout(30_000) }).catch(() => null);
    const body = r?.ok ? await r.json() as { parse?: { text: { "*": string } }; error?: { info: string } } : null;
    if (body?.parse) return body.parse.text["*"];
    if (body?.error || attempt === 8) throw new Error(`${title}: ${body?.error?.info ?? r?.status ?? "no answer"}`);
    await sleep(Number(r?.headers.get("retry-after") ?? 0) * 1_000 + Math.min(60_000, 4_000 * 2 ** attempt)); // at least as long as the server asks
  }
}

const FILE = "catalog/author-works.json", PART = 16_000;
type Part = { section: string; url: string; chars: number };
const index: Record<string, Part[]> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
for (const id of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(AUTHOR_WORKS)) {
  const work = AUTHOR_WORKS[id], author = AUTHORS.find(a => a.id === id);
  if (!work || !author) throw new Error(`No works for ${id}`);
  // India: 60 years after the author's death, or after first publication if that came later.
  if (Math.max(author.deathYear, work.published) + 60 >= new Date().getFullYear()) throw new Error(`${work.title} is not in the public domain`);
  const kept = join(".sources", "authors", id), out = join("public/texts/authors", id), parts: Part[] = [], texts: string[] = [], left: string[] = [];
  mkdirSync(kept, { recursive: true });
  for (const [i, section] of work.sections.entries()) {
    const saved = join(kept, `${i + 1}.html`), title = work.root + section;
    if (!existsSync(saved)) { writeFileSync(saved, await page(work.host, title)); await sleep(3_500); }
    const { text, quality } = cleanWikisource(readFileSync(saved, "utf8"));
    if (quality === null || quality < 3 || text.length < 300) { left.push(`${section} (grade ${quality}, ${text.length})`); continue; } // nobody has proofread it
    for (const piece of chunk(text, PART)) { texts.push(piece); parts.push({ section, url: `https://${work.host}/wiki/${encodeURIComponent(title.replaceAll(" ", "_")).replaceAll("%2F", "/")}`, chars: piece.length }); }
  }
  rmSync(out, { recursive: true, force: true }); // written only by this script
  mkdirSync(out, { recursive: true });
  texts.forEach((t, i) => writeFileSync(join(out, `${i + 1}.txt`), t));
  index[id] = parts;
  writeFileSync(FILE, JSON.stringify(index, null, 1) + "\n");
  console.log(id, `${parts.length} files, ${parts.reduce((n, p) => n + p.chars, 0)} characters`, left.length ? `LEFT OUT: ${left.join(", ")}` : "");
}
