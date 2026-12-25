/** India: copyright lasts 60 years after the calendar year of the author's death. */
const TERM = 60;

/** English and the languages of India's Eighth Schedule. */
const LANGUAGES = new Set(["en", "as", "bn", "brx", "doi", "gu", "hi", "kn", "kok", "ks", "mai", "ml", "mni", "mr", "ne", "od", "or", "pa", "sa", "sat", "sd", "ta", "te", "ur"]);

export type RightsFacts = {
  originalLanguage: string;
  textLanguage: string;
  /** If sources disagree, the latest year they give. */
  authorDeathYear: number | null;
  publishedYear: number | null;
  translator?: string | null;
  translatorDeathYear?: number | null;
};
export type Rights = { allowed: true; freeSince: number } | { allowed: false; reasons: string[] };

const yearInIndia = (now: Date) => Number(new Intl.DateTimeFormat("en", { timeZone: "Asia/Kolkata", year: "numeric" }).format(now));
const base = (code: string) => code.split("-")[0]!.toLowerCase();

export function checkRights(f: RightsFacts, now = new Date()): Rights {
  const reasons: string[] = [], year = yearInIndia(now);
  const freeFrom = (who: string, died: number | null | undefined) => {
    if (!Number.isInteger(died)) { reasons.push(`We don't know when the ${who} died, so we can't confirm the rights.`); return 0; }
    const from = died! + TERM + 1;
    if (from > year) reasons.push(`The ${who} died in ${died}, so this is under copyright in India until the end of ${from - 1}.`);
    return from;
  };
  if (!LANGUAGES.has(base(f.originalLanguage))) reasons.push("We only tell books first written in an Indian language or English.");
  let freeSince = freeFrom("author", f.authorDeathYear);
  if (base(f.textLanguage) !== base(f.originalLanguage) || f.translator) freeSince = Math.max(freeSince, freeFrom("translator", f.translatorDeathYear));
  if (!Number.isInteger(f.publishedYear)) reasons.push("We don't know when this was first published, so a person has to check the rights.");
  else if (Number.isInteger(f.authorDeathYear) && f.publishedYear! > f.authorDeathYear!) reasons.push("This was published after the author's death, so a person has to check the rights.");
  return reasons.length ? { allowed: false, reasons } : { allowed: true, freeSince };
}
