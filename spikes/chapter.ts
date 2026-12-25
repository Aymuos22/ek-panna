// The app's own pipeline on the first chapter of Godaan: real model for the words, stand-in pictures, stops before the voice.
// MODE=live only. The database file keeps every answer, so running this again pays only for what is missing.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { sarvam } from "../src/worker/providers/sarvam.ts";
import { createStudio } from "../src/worker/pipeline/studio.ts";
import { makeStory } from "../src/worker/pipeline/story.ts";
import { Fatal, Paused } from "../src/worker/pipeline/errors.ts";
import { CAPS, LIVE, OUT, ledger, secret } from "./lib.ts";
if (!LIVE) { console.log("Nothing to do in mock mode."); process.exit(); }
const root = join(import.meta.dirname, ".."), file = new DatabaseSync(join(OUT, "chapter.db"));
file.exec("PRAGMA foreign_keys = OFF; CREATE TABLE IF NOT EXISTS done (name TEXT PRIMARY KEY, value TEXT)");
if (!file.prepare("SELECT 1 FROM sqlite_master WHERE name = 'provider_cache'").get())
  for (const f of readdirSync(join(root, "migrations")).sort()) file.exec(readFileSync(join(root, "migrations", f), "utf8"));
// Just enough of D1 for the pipeline.
const statement = (sql: string, args: any[] = []): any => ({
  bind: (...a: any[]) => statement(sql, a),
  first: async (col?: string) => { const r: any = file.prepare(sql).get(...args); return r ? (col ? r[col] : r) : null; },
  all: async () => ({ results: file.prepare(sql).all(...args) }), run: async () => file.prepare(sql).run(...args),
});
const db: any = { prepare: statement, batch: async (all: any[]) => { for (const x of all) await x.run(); } };
const room = CAPS.inr - ledger.total("inr") - 0.05, hold = ledger.reserve("chapter", "inr", room);
const spent = () => (file.prepare("SELECT coalesce(sum(amount),0) AS n FROM usage WHERE unit = 'inr'").get() as any).n as number;
const before = spent(), refuse = async () => { throw new Fatal("no voice in this trial"); };
const chapter = readFileSync(join(import.meta.dirname, "input/godaan-1.txt"), "utf8");
const providers: any = { ...sarvam(secret("SARVAM_API_KEY")), tts: { speak: refuse }, images: { generate: async () => ({ data: new Uint8Array(1), contentType: "image/png" }) } };
const studio = createStudio({ db, files: { put: async () => {} } as any, providers, mode: "live", storyId: "chapter", limits: { inrTotal: before + room, inrPerStory: before + room, inrPerDay: before + room } });
const log: string[] = [];
async function run(name: string, fn: () => Promise<any>) {
  const old: any = file.prepare("SELECT value FROM done WHERE name = ?").get(name); if (old) return JSON.parse(old.value);
  for (let n = 1; ; n++) {
    const from = spent(), t = Date.now();
    try {
      const v = await fn(); file.prepare("INSERT INTO done VALUES (?, ?)").run(name, JSON.stringify(v ?? null));
      if (!name.startsWith("image")) log.push(`${name}: ok, try ${n}, ${((Date.now() - t) / 1000).toFixed(0)} s, ₹${(spent() - from).toFixed(3)}`); return v;
    } catch (e: any) { log.push(`${name}: try ${n} ${e.message.slice(0, 200)} (₹${(spent() - from).toFixed(3)})`); if (n === 5 || e instanceof Fatal || e instanceof Paused) throw e; }
  }
}
try {
  await makeStory({ storyId: "chapter", bookId: "godaan", language: "hi-IN", bookTitle: "गोदान", author: "Munshi Premchand", authorNative: "प्रेमचंद", voice: "x", gender: "male", sample: false, variant: 0, original: "hi-IN" },
    { db, files: { put: async () => {} } as any, source: { pages: async () => [{ id: "1", chars: chapter.length }], text: async () => chapter }, studio, run: run as any });
} catch (e: any) { log.push("stopped: " + e.message.slice(0, 600)); }
hold.settle(spent() - before);
const all = Object.fromEntries((file.prepare("SELECT name, value FROM done").all() as any[]).filter(r => !r.name.startsWith("image")).map(r => [r.name, JSON.parse(r.value)]));
writeFileSync(join(OUT, "chapter.json"), JSON.stringify(all, null, 1));
console.log(log.join("\n")); console.log(`this run ₹${(spent() - before).toFixed(2)}, trial total ₹${ledger.total("inr").toFixed(2)}`);
