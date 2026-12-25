export const LIMITS = {
  imagesPerStory: 30,
  neuronsPerDay: 10_000, // Workers AI free allocation, resets at 00:00 UTC
  inrPerStory: 60,
  chunkChars: 8_000,
  narrationCharsPerScene: 2_500, // bulbul REST limit
  narrationCharsPerStory: 12_000,
};

/** List prices read on 25 Dec 2026, INR excluding GST. sarvam-105b is introductory until the end of 2026. */
export const PRICES = {
  llmInput: 10 / 1e6,
  llmOutput: 25 / 1e6,
  ttsChar: 2 / 1000,
  neuronsPerImage: 104.2,
  neuronsPerReference: 5.7,
};

export const IMAGE = { width: 1024, height: 576, style: "2D storybook illustration, clean ink outlines, warm muted colours, rural north India in the 1930s, no text" };

/** Upper-bound cost of a full run, shown before anything is generated. */
export function estimateRun(sourceChars: number) {
  const chunks = Math.ceil(sourceChars / LIMITS.chunkChars);
  // At most one token per character in; one bible call, then up to two script and fact-check rounds.
  const llm = sourceChars * PRICES.llmInput + chunks * 4_000 * PRICES.llmOutput + 5 * (30_000 * PRICES.llmInput + 8_000 * PRICES.llmOutput);
  const tts = LIMITS.narrationCharsPerStory * PRICES.ttsChar;
  return { inr: Math.ceil((llm + tts) * 100) / 100, neurons: Math.ceil(LIMITS.imagesPerStory * PRICES.neuronsPerImage) };
}
