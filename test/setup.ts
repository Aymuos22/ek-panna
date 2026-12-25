import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach } from "vitest";
import { rememberHuman } from "../src/worker/human.ts";
import { seedStatements } from "../catalog/seed.ts";

export const runSeed = () => env.DB.batch(seedStatements().map(s => env.DB.prepare(s)));
beforeEach(async () => { await applyD1Migrations(env.DB, env.TEST_MIGRATIONS); });

/** A new visitor who has passed the bot check. */
export async function visitor() {
  const id = crypto.randomUUID();
  await rememberHuman(env.DB, id);
  return { id, cookie: `reader=${id}` };
}
