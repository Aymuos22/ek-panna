import type { LanguageCode } from "../shared/languages.ts";

export type Gender = "male" | "female";

/** Content Studio's preset voices, from the list its API gives. Shubh also tells the Hindi story. */
export const DUB_VOICES: Record<Gender, string> = { male: "shubh", female: "ishita" };

/** Stock bulbul:v4-flash voices. Chosen from the names in the docs, so listen to each before going live. */
export const VOICES: Record<LanguageCode, Record<Gender, string>> = {
  "hi-IN": { male: "shubh_hi_stories_dramatic", female: "roopa_hi_narration" },
  "bn-IN": { male: "arnab_bn_conversation", female: "roopa_bn_conversational" },
  "en-IN": { male: "shubh_en_audiobook", female: "simran_en_narration" },
  "gu-IN": { male: "bhavik_gu_conversation", female: "pooja_gu_conversational" },
  "kn-IN": { male: "prajwal_kn_narration", female: "chaitra_kn_narration" },
  "ml-IN": { male: "midhun_ml_companion", female: "anagha_ml_companion" },
  "mr-IN": { male: "soham_mr_narration", female: "mrunal_mr_narration" },
  "od-IN": { male: "debasish_or_narration", female: "barsha_or_stories" },
  "pa-IN": { male: "anand_pa_conversation", female: "harpreet_pa_narration" },
  "ta-IN": { male: "gokul_ta_narration", female: "meenakshi_ta_narration" },
  "te-IN": { male: "raviteja_te_narration", female: "kavitha_te_narration" },
};
