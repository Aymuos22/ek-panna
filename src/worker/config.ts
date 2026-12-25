export const LIMITS = {
  imagesPerStory: 30,
  neuronsPerDay: 10_000, // Workers AI free allocation, resets at 00:00 UTC
  inrPerStory: 60, // each language of a book counts as its own story
  inrPerDay: 100, // whole app, resets at 00:00 UTC
  inrTotal: 500, // everything ever spent, the last line of defence for the credits
  unitsPerRun: 35, // a free Workflow run may make 50 outside calls; most units make one
  newBooksPerDay: 1, // per person
  openRequests: 3, // per person
  clicksPerDay: 50, // per person
  triesPerLogin: 10, // sign-ins to one email address in 15 minutes
  triesPerNetwork: 40, // sign-ins and sign-ups from one network in 15 minutes. Many homes can share one address
  translateChars: 1_000, // mayura:v1 limit per request
  chunkChars: 8_000,
  narrationCharsPerScene: 2_500, // bulbul REST limit
  narrationCharsPerStory: 12_000,
  moments: [8, 10], // scenes in a story. Ten of about 850 characters play for roughly ten minutes
  sceneChars: [700, 1_000], // asked for
  sceneCharsMax: 1_300, // longer is pointed out to the person who checks the text
  teaserChars: 1_700, // about two minutes
  cardsPerStory: 5,
  minCards: 3, // fewer good ones than this and the story goes without
  cardChars: 500, // keeps a full-length translation within inrPerStory
};

/** List prices read on 25 Dec 2026, INR excluding GST. sarvam-105b is introductory until the end of 2026. */
export const PRICES = {
  llmInput: 10 / 1e6,
  llmOutput: 25 / 1e6,
  ttsChar: 2 / 1000,
  translateChar: 2 / 1000,
  neuronsPerImage: 104.2,
  neuronsPerReference: 5.7,
};

/** After this day the price above is no longer known, so live script calls stop until someone updates both. */
export const LLM_PRICE_UNTIL = "2026-12-31";

export const IMAGE = { width: 1024, height: 576, style: "2D storybook illustration, clean ink outlines, warm muted colours, no text" };

/** Upper-bound cost of a full run, shown before anything is generated. */
export function estimateRun(sourceChars: number) {
  const chunks = Math.ceil(sourceChars / LIMITS.chunkChars);
  // At most one token per character in; a story bible and a plan; every scene and the teaser written twice, with room for as many rewrites.
  const llm = sourceChars * PRICES.llmInput + chunks * 4_000 * PRICES.llmOutput + 2 * (30_000 * PRICES.llmInput + 8_000 * PRICES.llmOutput)
    + 4 * (LIMITS.moments[1]! + 1) * (7_000 * PRICES.llmInput + 2_000 * PRICES.llmOutput);
  const cards = 4 * (30_000 * PRICES.llmInput + 3_000 * PRICES.llmOutput); // written and checked, twice at most
  const tts = LIMITS.narrationCharsPerStory * PRICES.ttsChar;
  return { inr: Math.ceil((llm + cards + tts) * 100) / 100, neurons: Math.ceil(LIMITS.imagesPerStory * PRICES.neuronsPerImage) };
}

/** Cost of one more language. Translations can run longer than the original, so narration allows for 25% more. */
export function estimateTranslation(chars: number = LIMITS.narrationCharsPerStory) {
  const cards = LIMITS.cardsPerStory * LIMITS.cardChars * PRICES.translateChar;
  return { inr: Math.ceil((cards + chars * PRICES.translateChar + chars * 1.25 * PRICES.ttsChar) * 100) / 100, neurons: 0 };
}
