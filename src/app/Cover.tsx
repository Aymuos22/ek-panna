import type { Book } from "../shared/api.ts";

const INKS: Record<string, string> = { "social-novel": "bg-leaf", "love-story": "bg-brick", "historical-fiction": "bg-indigo-ink" };

export function Cover({ book, large = false }: { book: Book; large?: boolean }) {
  return (
    <div aria-hidden lang={book.originalLanguage} className={`flex shrink-0 flex-col justify-between rounded font-serif text-white ${INKS[book.genre?.id ?? ""] ?? "bg-leaf"} ${large ? "h-60 w-40 p-4" : "h-36 w-24 p-2.5"}`}>
      <span className={large ? "text-3xl leading-snug" : "text-lg leading-snug"}>{book.titleNative ?? book.title}</span>
      <span className={large ? "text-base leading-snug" : "text-xs leading-snug"}>{book.author.nameNative ?? book.author.name}</span>
    </div>
  );
}
