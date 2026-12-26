import type { CSSProperties } from "react";
import type { Book } from "../../shared/api.ts";
import { GenrePlate } from "./plates.tsx";
import { Print } from "./print.tsx";

/** The paper on the boards, by kind of novel. */
const BOARD: Record<string, string> = { "love-story": "#822832", "historical-fiction": "#2f3a34", "social-novel": "#6f4426" };
const seedOf = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7);

/** A book's own cover, small, as it lies beside its line in the contents. It is a thing, so by night it is dimmed and never cut the other way round. */
export function SmallCover({ book }: { book: Pick<Book, "id" | "genre"> }) {
  return (
    <span aria-hidden className="small-cover">
      <span className="binding" style={{ "--ground": BOARD[book.genre?.id ?? ""] ?? "#5b4a35" } as CSSProperties}>
        <Print name={`cover ${book.id}`} box="0 0 200 240" coarse={2.2} onCover className="print">{() => <GenrePlate genre={book.genre?.id ?? ""} seed={seedOf(book.id)} />}</Print>
      </span>
    </span>
  );
}
