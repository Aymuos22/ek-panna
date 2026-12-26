import type { ReactNode } from "react";
import type { Book, ChatOffer } from "../shared/api.ts";
import { Link, useApi } from "./ui.tsx";

export const chatUrl = (book: string) => `/api/books/${encodeURIComponent(book)}/chat`;
export const PORTRAYAL = "AI portrayal, not the author's real words";

/** The way to the talk with a book's author. instead: what stands here when that isn't possible for this book. */
export function TalkToAuthor({ book, language, spoils = false, className = "", instead = null }: { book: Book; language?: string; spoils?: boolean; className?: string; instead?: ReactNode }) {
  const [state] = useApi<ChatOffer>(chatUrl(book.id), { remember: true });
  if (state.kind === "loading") return null; // most books have none, so nothing is promised
  if (state.kind !== "ready") return instead;
  return (
    <section aria-labelledby="author-talk" className={`keep ${className}`}>
      <h2 id="author-talk" className="text-xl font-semibold">Talk to the author</h2>
      <p className="mt-2 text-base">Ask {book.author.name} about the story, try out a theory, or imagine another ending together.{spoils && " It can give away the whole story."}</p>
      <p className="mt-1 font-sans text-sm text-muted">{PORTRAYAL}</p>
      <Link to={`/chat/${encodeURIComponent(book.id)}${language ? `?language=${language}` : ""}`} className="btn-quiet mt-4">{state.data.chats.length ? "Go on talking" : "Start a conversation"}</Link>
    </section>
  );
}
