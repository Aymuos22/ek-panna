// Scenes written straight from the book's text instead of from event notes, as the author tells it. MODE=live only.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chunk } from "../src/worker/pipeline/text.ts";
import { LIVE, OUT, ledger, secret } from "./lib.ts";
if (!LIVE) { console.log("Nothing to do in mock mode."); process.exit(); }
const book = readFileSync(join(import.meta.dirname, "input/godaan-1.txt"), "utf8"), key = secret("SARVAM_API_KEY");
const parts = chunk(book.slice(book.indexOf("होरीराम ने दोनों")), 4000);
async function ask(label: string, system: string, prompt: string, effort: string, temperature: number, max_tokens: number) {
  const hold = ledger.reserve(label, "inr", (system.length + prompt.length) * 1e-5 + max_tokens * 2.5e-5);
  const r = await fetch("https://api.sarvam.ai/v2/chat/completions", { method: "POST", signal: AbortSignal.timeout(110_000), headers: { "api-subscription-key": key, "content-type": "application/json" },
    body: JSON.stringify({ model: "sarvam-105b", reasoning_effort: effort, temperature, max_tokens, messages: [{ role: "system", content: system }, { role: "user", content: prompt }] }) });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 200)}`);
  const j: any = await r.json(), inr = j.usage.prompt_tokens * 1e-5 + j.usage.completion_tokens * 2.5e-5; hold.settle(inr);
  return { text: (j.choices[0].message.content ?? "").trim() as string, inr, out: j.usage.completion_tokens, finish: j.choices[0].finish_reason };
}
const WRITER = `You write the spoken narration for an animated retelling of a novel, in simple, warm, everyday Hindi in Devanagari.
The narrator is the author, Premchand, sitting with a listener and telling the story. He is not a person in the story: speak of every character by name, in the third person. He may turn to the listener now and then.
Tell only what happens in the passage. Get right who does what, who gives what to whom, and how each person feels. Show the turning point and why it matters. Keep small concrete details from the passage.
If you use a character's words, copy them exactly from the passage inside “ ”.
Do not describe looks or clothes, do not mention scenes or pictures, and do not add greetings or a moral. Reply with the narration only.`;
const flat = (x: string) => x.replace(/[^\p{L}\p{M}\p{N}]/gu, "");
const small = chunk(book.slice(book.indexOf("होरीराम ने दोनों")), 2000);
const TASK = (n: string) => `Carry on in the middle of the story, with no introduction. Tell this passage in ${n}. Before writing a sentence, be sure who speaks, who gives and who receives. Keep how it ends.`;
const jobs = [
  ...small.slice(-4).map((passage, i) => ({ name: `short passage ${i + 1}/4`, passage, before: small[small.length - 5 + i]!, effort: "none", n: "5 to 7 short sentences, at most 600 characters", max: 1200 })),
  ...[2, 3].map(i => ({ name: `thinking, long passage ${i + 1}`, passage: parts[i]!, before: parts[i - 1]!, effort: "low", n: "6 to 8 short sentences, at most 800 characters", max: 16_000 })),
];
const done: any[] = [];
await Promise.all(jobs.map(async ({ name, passage, before, effort, n, max }) => {
  try {
    const s = await ask("scene", WRITER, `Just before this passage (already told, only for context):\n${before.slice(-300)}\n\n<passage>\n${passage}\n</passage>\n\n${TASK(n)}`, effort, 0.4, max);
    const quotes = [...s.text.matchAll(/[“"]([^”"]+)[”"]/g)].map(m => m[1]!);
    done.push({ name, ...s, quotes: `${quotes.filter(q => flat(passage).includes(flat(q))).length}/${quotes.length}` });
    writeFileSync(join(OUT, "scenes-size.json"), JSON.stringify(done, null, 1));
  } catch (e: any) { done.push({ name, text: "FAILED " + e.message, inr: 0 }); }
}));
for (const x of done.sort((a, b) => a.name.localeCompare(b.name))) console.log(`\n--- ${x.name}: ${x.text.length} chars, quotes ${x.quotes}, ${x.finish}, ${x.out} tokens, ₹${x.inr.toFixed(3)}\n${x.text}`);
console.log("spent", ledger.total("inr").toFixed(2));
