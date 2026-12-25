import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach } from "vitest";
import { seedStatements } from "../catalog/seed.ts";

export const runSeed = () => env.DB.batch(seedStatements().map(s => env.DB.prepare(s)));
beforeEach(async () => { await applyD1Migrations(env.DB, env.TEST_MIGRATIONS); });
