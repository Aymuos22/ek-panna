import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => ({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      // Fixed here so a local .dev.vars can never switch tests to live providers.
      miniflare: { bindings: { PROVIDER_MODE: "mock", TEST_MIGRATIONS: await readD1Migrations("./migrations") } },
    }),
  ],
  test: { include: ["test/**/*.test.ts"], setupFiles: ["./test/setup.ts"] },
}));
