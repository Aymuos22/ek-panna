import { spawn } from "node:child_process";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { type Plugin, defineConfig } from "vite";

/** Makes the sample story once the dev server is up. Without --yes it can never spend anything.
 * --takeover: a run cut off when the last server stopped would otherwise hang. */
const sampleStory = (): Plugin => ({
  name: "sample-story",
  apply: "serve",
  configureServer(server) {
    server.httpServer?.once("listening", () => {
      const address = server.httpServer!.address();
      const port = typeof address === "object" ? address?.port : undefined;
      spawn(process.execPath, ["scripts/generate.mjs", "--takeover"], { stdio: "inherit", env: { ...process.env, APP_URL: `http://localhost:${port}` } });
    });
  },
});

export default defineConfig({ plugins: [react(), tailwindcss(), cloudflare(), sampleStory()] });
