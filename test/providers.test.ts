import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createProviders } from "../src/worker/providers/index.ts";

describe("providers", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("mocks by default and never uses the network", async () => {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    const p = createProviders({ ...env, PROVIDER_MODE: undefined } as unknown as Env);
    expect(JSON.parse((await p.llm.complete({ task: "factcheck", system: "", prompt: "", jsonSchema: {}, maxTokens: 10 })).text)).toEqual({ problems: [] });
    const hindi = { text: "झलक", from: "hi-IN", speakerGender: "male", mode: "formal" } as const;
    expect(await p.translator.translate({ ...hindi, to: "bn-IN" })).toBe("এক ঝলক");
    await expect(p.translator.translate({ ...hindi, to: "ta-IN" })).rejects.toThrow(/No sample translation/);
    const image = await p.images.generate({ prompt: "<b>", width: 10, height: 10 });
    expect(new TextDecoder().decode(image.data)).not.toContain("<b>");
    const audio = await p.tts.speak("x".repeat(150), "hi-IN", "v");
    expect(new TextDecoder().decode(audio.data.slice(0, 4))).toBe("RIFF");
    expect(audio.durationMs).toBeCloseTo(10_000, -2);
    await expect(p.source.pages("unknown")).rejects.toThrow(/No sample text/);
    expect(network).not.toHaveBeenCalled();
  });
  it("refuses unknown modes, and live without its keys", () => {
    const mode = (PROVIDER_MODE: string, more = {}) => () => createProviders({ ...env, SARVAM_API_KEY: undefined, AI: undefined, PROVIDER_MODE, ...more } as unknown as Env);
    expect(mode("Mock")).toThrow(/Unknown/);
    expect(mode("live")).toThrow(/SARVAM_API_KEY/);
    expect(mode("live", { SARVAM_API_KEY: "k" })).toThrow(/AI binding/);
    expect(mode("live", { SARVAM_API_KEY: "k", AI: {} })).not.toThrow();
  });
});
