import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Cache, CapError, LIVE, Ledger, chunk } from "../lib.ts";
const dir = () => mkdtempSync(join(tmpdir(), "spike-"));
test("mock is the default", () => assert.equal(LIVE, false));
test("the cap blocks before spending, and settling frees the difference", () => {
  const l = new Ledger(join(dir(), "l.json"), { inr: 1, neurons: 1 });
  const h = l.reserve("a", "inr", 0.9);
  assert.throws(() => l.reserve("b", "inr", 0.2), CapError);
  h.settle(0.1);
  l.reserve("b", "inr", 0.2);
  assert.ok(Math.abs(l.total("inr") - 0.3) < 1e-9);
});
test("a repeat request is served from cache; a failure is not cached", async () => {
  const c = new Cache(dir()); let calls = 0;
  await assert.rejects(c.get("x", 1, async () => { throw new Error("no"); }));
  for (let i = 0; i < 2; i++) assert.equal(String(await c.get("x", 1, async () => { calls++; return Buffer.from("v"); })), "v");
  assert.equal(calls, 1);
});
test("chunks keep all text and respect the limit", () => {
  const t = "एक वाक्य है। दूसरा वाक्य!\n".repeat(50) + "क".repeat(130);
  const p = chunk(t, 100);
  assert.equal(p.join(""), t);
  assert.ok(p.every(x => x.length > 0 && x.length <= 100));
});
