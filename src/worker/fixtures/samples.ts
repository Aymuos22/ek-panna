import { TRANSLATIONS } from "./godaan-translations.ts";

/** A sample story. Its text is what the made-up model answers with. */
export type Script = {
  title: string; scenes: { title: string; narration: string; eventIds: string[]; visual: string }[];
  teaser: { title: string; narration: string; eventIds: string[]; imageFromScene: number }[];
};

/** Premchand's Nirmala, the one book that can be requested in the sample version. */
export const NIRMALA = "nirmala-q17012527";
/** What can be played without live providers. */
export const SAMPLE_LANGUAGES: Record<string, string[]> = { godaan: ["hi-IN", ...Object.keys(TRANSLATIONS)], [NIRMALA]: ["hi-IN"] };
