/** How far into the book each main screen lies. The other screens have no page turn. */
const DEPTH = new Map([["", 0], ["book", 1], ["request", 1], ["requests", 1], ["listen", 2]]);
export type Turn = "forward" | "back";

/** Which way the page turns, or null for none. steps: how far the browser's back or forward button went, 0 for a link. */
export function turnBetween(from: string, to: string, steps: number): Turn | null {
  const a = DEPTH.get(from.split("/")[1] ?? ""), b = DEPTH.get(to.split("/")[1] ?? "");
  if (a === undefined || b === undefined || from.split("/")[1] === to.split("/")[1]) return null;
  if (steps) return steps < 0 ? "back" : "forward";
  return b < a ? "back" : "forward";
}
