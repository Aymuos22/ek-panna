// node scripts/talk-agent.ts [book]
// Prints the settings of the voice agent that talks about a book, and writes the book's knowledge file. Changes nothing on Sarvam's side:
// the agent is made by hand in Sarvam's dashboard. Set APP_URL and ADMIN_TOKEN to use a story from the live site.
import { mkdirSync, writeFileSync } from "node:fs";
import { TALK_AGENT } from "../src/worker/providers/talker.ts";

const book = process.argv[2] ?? "godaan", base = process.env.APP_URL ?? "http://localhost:5173";
const { name, greeting, instructions, variables, settings } = TALK_AGENT;
console.log([`NAME\n${name}`, `GREETING\n${greeting}`, `INSTRUCTIONS\n${instructions}`,
  `INPUT VARIABLES, with their default values\n${Object.entries(variables).map(([k, v]) => `${k} = ${v}`).join("\n")}`,
  `SETTINGS\n${Object.entries(settings).map(([k, v]) => `${k}: ${v}`).join("\n")}`].join("\n\n"));
try {
  const r = await fetch(`${base}/api/admin/talk/${encodeURIComponent(book)}`, { headers: process.env.ADMIN_TOKEN ? { authorization: `Bearer ${process.env.ADMIN_TOKEN}` } : {} });
  const got = await r.json() as { title: string; text: string; error?: { message: string } };
  if (!r.ok) throw new Error(got.error?.message ?? String(r.status));
  mkdirSync("out", { recursive: true });
  writeFileSync(`out/${book}.md`, got.text);
  console.log(`\nKNOWLEDGE BASE\nName: ${got.title}\nDescription: Everything known about the book ${got.title}: its story, its people, what happens in each chapter and lines from it. Search it before any answer about ${got.title}.\nFile: out/${book}.md, ${got.text.length} characters`);
} catch (e) {
  console.error(`\n[talk] No knowledge file: ${(e as Error).message}. Is the app running, and the story ready?`);
  process.exitCode = 1;
}
