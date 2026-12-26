import { CHAT_LIMIT } from "../shared/starters.ts";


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
  listenSeconds: 28, // Saaras hears 30 seconds at a time
  compareChars: 14_000, // of the book, shown to the models that compare a scene with it
  scansPerRead: 10, // files in one Document AI job
  trailerMs: 30_000,
  chatChars: CHAT_LIMIT, // in one message to the author
  chatReplyChars: 900, // the answer stops at the end of a sentence
  chatReplyTokens: 700,
  chatPassageChars: 900,
  chatFromBook: 8, // passages shown to the model for one answer
  chatFromAuthor: 3,
  chatMessagesPerPerson: 20, // a day
  chatMessagesPerDay: 120, // whole app, at most about Rs 30
  chatVoicesPerPerson: 3, // answers read aloud, a day
  chatVoicesPerDay: 15, // whole app, at most Rs 27
  chatInrTotal: 150, // everything ever spent on talking to authors, setting it up included. The other limits hold as well
  chatsPerPerson: 50,
  chatKeptDays: 90, // after the last message
  planDays: [3, 7, 14, 21, 30], // the reading plans on offer. A fixed list keeps the number of paid ones small
  planTries: 3, // for one plan
  plansPerDay: 20, // whole app
  planSeconds: 300, // an agent that takes longer has failed
  eventsPerChapter: 3, // told to the agent
  dictationsPerPerson: 10, // a day
  dictationsPerDay: 100, // whole app, at most Rs 25
  talkMinutes: 3, // must be the agent's own "Max call length" in Sarvam's dashboard
  talksPerPerson: 2, // a day
  talksPerDay: 5, // whole app, at most Rs 70
  cardChars: 500, // keeps a full-length translation within inrPerStory
};

/** List prices read on 25 Dec 2026, INR excluding GST. sarvam-105b is introductory until the end of 2026. */
export const PRICES = {
  llmInput: 10 / 1e6,
  llmOutput: 25 / 1e6,
  ttsChar: 2 / 1000,
  translateChar: 2 / 1000,
  secondInput: 14 / 1e6, // DeepSeek on Token Factory, also introductory until the end of 2026
  secondOutput: 55 / 1e6,
  decideInput: 4 / 1e6, // Prism's answers are free
  embedInput: 2 / 1e6, // EmbeddingGemma 2, read on 26 Dec 2026
  listenSecond: 0.49 / 60,
  scannedPage: 0.5,
  dictateSecond: 0.5 / 60, // silence too
  talkMinute: 3.5, // each started minute, models included. Read on 26 Dec 2026
  dubSecond: 40 / 60, // for each language, without the editor flow, which doubles it
  /** Sarvam's docs give no price for a Managed Agents run. Live plans stay off until one has been tried and its highest cost is written here. */
  agentRun: null as number | null,
  neuronsPerImage: 104.2,
  neuronsPerReference: 5.7,
};

/** After this day the prices of both language models are no longer known, so live calls to them stop until someone updates this and them. */
export const LLM_PRICE_UNTIL = "2026-12-31";

export const IMAGE = { width: 1024, height: 576, style: "2D storybook illustration, clean ink outlines, warm muted colours, no text" };

/** Voice at its slowest, about 12 characters a second. */
const listening = (chars: number) => (chars / 12) * PRICES.listenSecond;
/** Each scene is compared with its passage by two models, and once more after a correction. */
const checking = 2 * LIMITS.moments[1]! * (18_000 * PRICES.decideInput + 18_000 * PRICES.secondInput + 1_000 * PRICES.secondOutput);

/** Listening and comparing are extras: they get what the rest leaves of the budget, and are left out when nothing is left. */
const withExtras = (needed: number, extras: number) => Math.ceil(Math.max(needed, Math.min(needed + extras, LIMITS.inrPerStory)) * 100) / 100;

/** Upper-bound cost of a full run, shown before anything is generated. scans: pages that have to be read from pictures. */
export function estimateRun(sourceChars: number, scans = 0) {
  const chunks = Math.ceil(sourceChars / LIMITS.chunkChars);
  // At most one token per character in; a story bible and a plan; every scene and the teaser written twice, with room for as many rewrites.
  const llm = sourceChars * PRICES.llmInput + chunks * 4_000 * PRICES.llmOutput + 2 * (30_000 * PRICES.llmInput + 8_000 * PRICES.llmOutput)
    + 4 * (LIMITS.moments[1]! + 1) * (7_000 * PRICES.llmInput + 2_000 * PRICES.llmOutput);
  const cards = 4 * (30_000 * PRICES.llmInput + 3_000 * PRICES.llmOutput); // written and checked, twice at most
  const tts = LIMITS.narrationCharsPerStory * PRICES.ttsChar;
  return { inr: withExtras(llm + cards + tts + scans * PRICES.scannedPage, checking + listening(LIMITS.narrationCharsPerStory)), neurons: Math.ceil(LIMITS.imagesPerStory * PRICES.neuronsPerImage) };
}

/** Cost of one more language. Translations can run longer than the original, so narration allows for 25% more. */
export function estimateTranslation(chars: number = LIMITS.narrationCharsPerStory) {
  const cards = LIMITS.cardsPerStory * LIMITS.cardChars * PRICES.translateChar;
  return { inr: withExtras(cards + chars * PRICES.translateChar + chars * 1.25 * PRICES.ttsChar, listening(chars * 1.25) + checking), neurons: 0 };
}
