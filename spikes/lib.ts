// Shared guards: mock by default, content-addressed cache, hard spend caps.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const LIVE = process.env.MODE === "live";
export type Unit = "inr" | "neurons";
export const CAPS: Record<Unit, number> = { inr: 20, neurons: 2000 };

export class CapError extends Error {}

export class Ledger {
  file: string;
  caps: Record<Unit, number>;
  constructor(file: string, caps = CAPS) { this.file = file; this.caps = caps; }
  rows(): { label: string; unit: Unit; amount: number; at: string }[] {
    return existsSync(this.file) ? JSON.parse(readFileSync(this.file, "utf8")) : [];
  }
  total(unit: Unit) { return this.rows().filter(r => r.unit === unit).reduce((s, r) => s + r.amount, 0); }
  /** Records the worst case before the call; settle() lowers it to the real cost. */
  reserve(label: string, unit: Unit, amount: number) {
    if (this.total(unit) + amount > this.caps[unit])
      throw new CapError(`${label}: ${amount.toFixed(3)} ${unit} would pass the cap of ${this.caps[unit]} (used ${this.total(unit).toFixed(3)})`);
    const rows = this.rows();
    const i = rows.push({ label, unit, amount, at: new Date().toISOString() }) - 1;
    this.write(rows);
    return { settle: (real: number) => { const r = this.rows(); r[i].amount = real; this.write(r); } };
  }
  private write(rows: unknown) { writeFileSync(this.file, JSON.stringify(rows, null, 1)); }
}

export class Cache {
  dir: string;
  hits = 0;
  constructor(dir: string) { this.dir = dir; mkdirSync(dir, { recursive: true }); }
  async get(kind: string, input: unknown, make: () => Promise<Buffer>): Promise<Buffer> {
    const key = createHash("sha256").update(JSON.stringify([kind, input])).digest("hex").slice(0, 24);
    const path = join(this.dir, `${kind}-${key}`);
    if (existsSync(path)) { this.hits++; return readFileSync(path); }
    const out = await make();
    writeFileSync(path, out);
    return out;
  }
}

export const OUT = join(import.meta.dirname, "out", LIVE ? "live" : "mock");
mkdirSync(OUT, { recursive: true });
export const ledger = new Ledger(join(OUT, "ledger.json"));
export const cache = new Cache(join(OUT, "cache"));

export function secret(name: string): string {
  const file = join(import.meta.dirname, "..", ".dev.vars");
  const line = existsSync(file) ? readFileSync(file, "utf8").split("\n").find(l => l.startsWith(name + "=")) : undefined;
  const v = process.env[name] ?? line?.slice(name.length + 1).trim().replace(/^["']|["']$/g, "");
  if (!v) throw new Error(`${name} is missing from .dev.vars`);
  return v;
}

/** Split on sentence ends so each piece is at most max characters. */
export function chunk(text: string, max: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const s of text.match(/[^।.!?\n]+[।.!?\n]*\s*|[।.!?\n]+\s*/g) ?? []) {
    for (let i = 0; i < s.length; i += max) {
      const part = s.slice(i, i + max);
      if (cur.length + part.length > max) { out.push(cur); cur = ""; }
      cur += part;
    }
  }
  if (cur) out.push(cur);
  return out;
}
