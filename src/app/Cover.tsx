import type { Book } from "../shared/api.ts";

const INKS: Record<string, string> = { "social-novel": "bg-cover", "love-story": "bg-ribbon", "historical-fiction": "bg-cover" };

export function Cover({ book, large = false }: { book: Book; large?: boolean }) {
  return (
    <div aria-hidden lang={book.originalLanguage} className={`flex shrink-0 flex-col justify-between rounded font-serif text-on-cover ${INKS[book.genre?.id ?? ""] ?? "bg-cover"} ${large ? "h-60 w-40 p-4" : "h-36 w-24 p-2.5"}`}>
      <span className={large ? "text-2xl leading-snug" : "text-lg leading-snug"}>{book.titleNative ?? book.title}</span>
      <span className={large ? "text-base leading-snug" : "text-sm leading-snug"}>{book.author.nameNative ?? book.author.name}</span>
    </div>
  );
}
