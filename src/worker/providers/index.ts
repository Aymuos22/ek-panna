import { textSource } from "../text-source.ts";
import { type Runner, flux } from "./flux.ts";
import { mockProviders } from "./mock.ts";
import { planner } from "./planner.ts";
import { sarvam } from "./sarvam.ts";
import { talker } from "./talker.ts";
import type { Providers } from "./types.ts";

type Live = { SARVAM_API_KEY?: string; SARVAM_PLANNER_ID?: string; SARVAM_TALK_AGENT?: string; SARVAM_TALK_KEY?: string; AI?: Runner; MOCK_DELAY_MS?: string };

/** Live only when asked for by name and fully set up. Anything unclear is an error, never a paid call. */
export function createProviders(env: Env): Providers {
  const { SARVAM_API_KEY, SARVAM_PLANNER_ID, SARVAM_TALK_AGENT, SARVAM_TALK_KEY, AI, MOCK_DELAY_MS } = env as Env & Live, mode: string | undefined = env.PROVIDER_MODE;
  if (mode === undefined || mode === "mock") return mockProviders(Number(MOCK_DELAY_MS ?? 0));
  if (mode !== "live") throw new Error(`Unknown PROVIDER_MODE "${mode}". Use "mock" or "live".`);
  if (!SARVAM_API_KEY) throw new Error("PROVIDER_MODE=live needs the SARVAM_API_KEY secret.");
  if (!AI) throw new Error('PROVIDER_MODE=live needs the AI binding. Use the "live" environment in wrangler.jsonc.');
  return { ...sarvam(SARVAM_API_KEY), planner: planner(SARVAM_API_KEY, SARVAM_PLANNER_ID), talker: talker(SARVAM_TALK_KEY || SARVAM_API_KEY, SARVAM_TALK_AGENT), images: flux(AI), source: textSource(env.DB, env.ASSETS) };
}
