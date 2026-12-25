// node scripts/fetch-sources.ts [book...]
// Reads every chapter once, slowly, into .sources/ and checks it. Free. Reruns use the saved copies.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SOURCES, cleanGutenberg, cleanWikisource } from "../src/worker/sources.ts";

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function download(url: string): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, { headers: { "user-agent": "public-domain-book-reader/1.0" }, signal: AbortSignal.timeout(30_000) }).catch(() => null);
    const body = r?.ok ? await r.text() : "";
    if (body && !body.startsWith('{"error"')) return body;
    if (attempt === 8) throw new Error(`${url}: ${r?.status ?? "no answer"} ${body.slice(0, 200)}`);
    // Wait at least as long as the server asks, and longer each time.
    await sleep(Number(r?.headers.get("retry-after") ?? 0) * 1000 + Math.min(60_000, 4_000 * 2 ** attempt));
  }
}
async function saved(path: string, get: () => Promise<string>): Promise<string> {
  if (existsSync(path)) return readFileSync(path, "utf8");
  const body = await get();
  writeFileSync(path, body);
  await sleep(3_000);
  return body;
}

const report = existsSync("catalog/sources.json") ? JSON.parse(readFileSync("catalog/sources.json", "utf8")) : {};
const wanted = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(SOURCES);
for (const id of wanted) {
  const source = SOURCES[id];
  if (!source) throw new Error(`No source for ${id}`);
  const dir = join(".sources", id);
  mkdirSync(dir, { recursive: true });
  let texts: string[], lowestGrade: number | null = null;
  if (source.kind === "gutenberg") {
    texts = cleanGutenberg(await saved(join(dir, "book.raw.txt"), () => download(source.url)), source.chapters);
  } else {
    texts = [];
    for (const [i, page] of source.pages.entries()) {
      const url = `https://${source.host}/w/api.php?${new URLSearchParams({ action: "parse", page, prop: "text", format: "json", redirects: "1" })}`;
      const { text, quality } = cleanWikisource(JSON.parse(await saved(join(dir, `${i + 1}.json`), () => download(url))).parse.text["*"]);
      texts.push(text);
      if (quality !== null) lowestGrade = Math.min(lowestGrade ?? 4, quality);
    }
  }
  const short = texts.flatMap((t, i) => (t.length < 500 ? [`${i + 1} (${t.length})`] : []));
  writeFileSync(join(dir, "text.txt"), texts.join("\n\n"));
  report[id] = { chapters: texts.length, chars: texts.reduce((n, t) => n + t.length, 0), shortest: Math.min(...texts.map(t => t.length)), lowestGrade };
  writeFileSync("catalog/sources.json", JSON.stringify(report, null, 2) + "\n");
  console.log(id, JSON.stringify(report[id]), short.length ? `CHECK SHORT: ${short.join(", ")}` : "no short chapters");
}
