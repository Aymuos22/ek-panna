import { afterEach, describe, expect, it, vi } from "vitest";
import { createProviders } from "../src/worker/providers/index.ts";

describe("providers", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("mocks by default and never uses the network", async () => {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    const p = createProviders(undefined);
    expect(JSON.parse((await p.llm.complete({ task: "factcheck", system: "", prompt: "", jsonSchema: {}, maxTokens: 10 })).text)).toEqual({ problems: [] });
    expect(await p.translator.translate("a", "hi-IN", "bn-IN")).toBe("[bn-IN] a");
    const image = await p.images.generate({ prompt: "<b>", width: 10, height: 10 });
    expect(new TextDecoder().decode(image.data)).not.toContain("<b>");
    const audio = await p.tts.speak("x".repeat(150), "hi-IN", "v");
    expect(new TextDecoder().decode(audio.data.slice(0, 4))).toBe("RIFF");
    expect(audio.durationMs).toBeCloseTo(10_000, -2);
    await expect(p.source.pages("unknown")).rejects.toThrow(/No sample text/);
    expect(network).not.toHaveBeenCalled();
  });
  it("refuses live and unknown modes", () => {
    expect(() => createProviders("live")).toThrow(/not available yet/);
    expect(() => createProviders("Mock")).toThrow(/Unknown/);
  });
});
