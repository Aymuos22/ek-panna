import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach } from "vitest";
import seed from "../seed/dev.sql?raw";

export const runSeed = () => env.DB.batch(
  seed.replace(/^--.*$/gm, "").split(/;\s*(?:\n|$)/).filter(s => s.trim()).map(s => env.DB.prepare(s)),
);
beforeEach(async () => { await applyD1Migrations(env.DB, env.TEST_MIGRATIONS); });
