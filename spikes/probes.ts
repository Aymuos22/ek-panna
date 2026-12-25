// Runs the Workflow probes against WORKER_URL (default: local mock on :8799).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LIVE, OUT, ledger, secret } from "./lib.ts";
const base = process.env.WORKER_URL ?? "http://localhost:8799";
const headers = { "x-spike-token": LIVE ? secret("SPIKE_TOKEN") : "mock" };
const call = async (path: string, init: RequestInit = {}) => {
  const r = await fetch(base + path, { ...init, headers });
  if (!r.ok) throw new Error(`${path} ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r;
};
const ch = readFileSync(join(import.meta.dirname, "input/godaan-1.txt"), "utf8");
await call("/book", { method: "PUT", body: ch.repeat(90) }); // about 1M characters, a whole novel
const text = "होरी अपने मालिक से मिलने निकला। रास्ते में उसे एक सुंदर गाय दिखी, और उसके मन में बरसों पुरानी इच्छा जाग उठी।";
const run = Date.now().toString(36);
const probes = [
  { kind: "tts", text }, { kind: "image-decode" }, { kind: "image-raw" }, { kind: "chunk" },
  ...[1, 5, 10, 25, 50, 100, 400].map(n => ({ kind: "burn", n })),
].map(p => ({ ...p, id: `${run}-${p.kind}${"n" in p ? p.n : ""}` }));
ledger.reserve("workflow tts", "inr", text.length * 0.002);
ledger.reserve("workflow images", "neurons", 2 * 104.2);
const rows = await Promise.all(probes.map(async p => {
  const t0 = Date.now();
  await call("/start", { method: "POST", body: JSON.stringify(p) });
  let s: any;
  do { await new Promise(r => setTimeout(r, 1500)); s = await (await call("/status?id=" + p.id)).json(); }
  while (!["complete", "errored", "terminated"].includes(s.status) && Date.now() - t0 < 90_000);
  return { id: p.id, status: s.status, result: String(s.output ?? s.error?.message ?? JSON.stringify(s.error)).slice(0, 90), sec: Math.round((Date.now() - t0) / 1000) };
}));
console.table(rows);
writeFileSync(join(OUT, "probes.json"), JSON.stringify(rows, null, 1));
