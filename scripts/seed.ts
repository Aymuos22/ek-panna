// Writes the checked catalogue as SQL for "npm run db:setup".
import { mkdirSync, writeFileSync } from "node:fs";
import { seedStatements } from "../catalog/seed.ts";

mkdirSync(".wrangler", { recursive: true });
writeFileSync(".wrangler/seed.sql", seedStatements().map(s => s + ";\n").join(""));
