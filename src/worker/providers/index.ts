import { mockProviders } from "./mock.ts";
import type { Providers } from "./types.ts";

export function createProviders(mode: string | undefined, mockDelayMs = 0): Providers {
  if (mode === undefined || mode === "mock") return mockProviders(mockDelayMs);
  if (mode === "live") throw new Error("PROVIDER_MODE=live is not available yet: the real providers have not been added.");
  throw new Error(`Unknown PROVIDER_MODE "${mode}". Use "mock".`);
}
