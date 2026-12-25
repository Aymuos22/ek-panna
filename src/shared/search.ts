/** Folds spelling differences: case, accents, nukta, and doubled Latin letters, so "Godan" finds "Godaan". */
export const fold = (s: string) => s.normalize("NFKD").toLowerCase()
  .replace(/[\u0300-\u036f\u093c\u09bc\u200b-\u200d]/g, "")
  .replace(/([a-z])\1+/g, "$1")
  .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

/** Every word of the query must appear, in any order. */
export function matches(query: string, fields: (string | null)[]): boolean {
  const text = fold(fields.filter(Boolean).join(" "));
  return fold(query).split(" ").every(word => text.includes(word));
}
