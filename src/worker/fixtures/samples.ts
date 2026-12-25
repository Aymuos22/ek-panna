import { TRANSLATIONS } from "./godaan-translations.ts";

/** Premchand's Nirmala, the one book that can be requested in the sample version. */
export const NIRMALA = "nirmala-q17012527";
/** What can be played without live providers. */
export const SAMPLE_LANGUAGES: Record<string, string[]> = { godaan: ["hi-IN", ...Object.keys(TRANSLATIONS)], [NIRMALA]: ["hi-IN"] };
