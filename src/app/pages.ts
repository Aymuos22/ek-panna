/** How far into the book each screen lies. The wide sheets for the people who run the app have no page turn. */
const DEPTH = new Map([["", 0], ["book", 1], ["request", 1], ["requests", 1], ["account", 1], ["listen", 2], ["trailer", 2], ["chat", 4]]);
/** What follows a story, or its teaser, is the next spread of the same screen. */
export const AFTERWORD = "#afterword";
const screenOf = (path: string) => path.split(/[/#]/)[1] ?? "";
const depth = (path: string) => { const at = DEPTH.get(screenOf(path)); return at !== undefined && path.endsWith(AFTERWORD) ? at + 1 : at; };
export type Turn = "forward" | "back";

/** Which way the page turns, or null for none. steps: how far the browser's back or forward button went, 0 for a link. */
export function turnBetween(from: string, to: string, steps: number): Turn | null {
  const a = depth(from), b = depth(to);
  if (a === undefined || b === undefined || (a === b && screenOf(from) === screenOf(to))) return null;
  if (steps) return steps < 0 ? "back" : "forward";
  return b < a ? "back" : "forward";
}

/** The book that was open last on this visit: the one that follows the contents. */
export const lastOpened = { book: "" };
