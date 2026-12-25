/** Every language bulbul:v4-flash and mayura:v1 both support. code is Sarvam's; htmlLang differs only for Odia. */
const list = [
  { code: "hi-IN", name: "Hindi", native: "हिन्दी", script: "Devanagari" },
  { code: "bn-IN", name: "Bengali", native: "বাংলা", script: "Bengali" },
  { code: "en-IN", name: "English", native: "English", script: "Latin" },
  { code: "gu-IN", name: "Gujarati", native: "ગુજરાતી", script: "Gujarati" },
  { code: "kn-IN", name: "Kannada", native: "ಕನ್ನಡ", script: "Kannada" },
  { code: "ml-IN", name: "Malayalam", native: "മലയാളം", script: "Malayalam" },
  { code: "mr-IN", name: "Marathi", native: "मराठी", script: "Devanagari" },
  { code: "od-IN", name: "Odia", native: "ଓଡ଼ିଆ", script: "Oriya", htmlLang: "or-IN" },
  { code: "pa-IN", name: "Punjabi", native: "ਪੰਜਾਬੀ", script: "Gurmukhi" },
  { code: "ta-IN", name: "Tamil", native: "தமிழ்", script: "Tamil" },
  { code: "te-IN", name: "Telugu", native: "తెలుగు", script: "Telugu" },
] as const;

export type LanguageCode = (typeof list)[number]["code"];
export type Language = { code: LanguageCode; name: string; native: string; script: string; htmlLang?: string };
export const LANGUAGES: readonly Language[] = list;

export const findLanguage = (code: string) => LANGUAGES.find(l => l.code === code);
export const languageName = (code: string) =>
  LANGUAGES.find(l => l.code.split("-")[0] === code.split("-")[0])?.name ?? new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
export const htmlLang = (code: string) => findLanguage(code)?.htmlLang ?? code;

/** The language a book's own story is told in. British English books are told in Sarvam's English. */
export function originalStoryLanguage(bookLanguage: string): LanguageCode {
  const found = LANGUAGES.find(l => l.code.split("-")[0] === bookLanguage.split("-")[0]);
  if (!found) throw new Error(`We can't tell stories in ${bookLanguage}`);
  return found.code;
}
