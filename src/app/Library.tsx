import type { Book } from "../shared/api.ts";
import { languageName } from "./languages.ts";
import { Link, LoadError, useApi } from "./ui.tsx";

export function Library() {
  const [state, retry] = useApi<{ books: Book[] }>("/api/books");
  return (
    <div className="mx-auto max-w-3xl px-5 pb-16">
      <header className="border-b border-rule py-6">
        <h1 className="font-serif text-3xl font-semibold">Ek Panna</h1>
        <p className="mt-1 text-muted">Great novels, told in your language.</p>
      </header>
      <main className="pt-8">
        {state.kind === "loading" && <Loading />}
        {(state.kind === "error" || state.kind === "missing") && <LoadError what="the books" retry={retry} />}
        {state.kind === "ready" && (state.data.books.length === 0
          ? <p>No books here yet.</p>
          : <ul className="space-y-10">{state.data.books.map(b => <BookItem key={b.id} book={b} />)}</ul>)}
      </main>
    </div>
  );
}

function Loading() {
  return (
    <div role="status" className="flex gap-5 motion-safe:animate-pulse">
      <span className="sr-only">Loading books</span>
      <div className="h-44 w-28 shrink-0 rounded bg-rule" />
      <div className="grow space-y-3 pt-1">
        <div className="h-7 w-1/2 rounded bg-rule" />
        <div className="h-4 w-2/3 rounded bg-rule" />
        <div className="h-16 rounded bg-rule" />
      </div>
    </div>
  );
}

const minutes = (ms: number) => `${Math.max(1, Math.round(ms / 60_000))} min`;

function BookItem({ book }: { book: Book }) {
  const { author } = book;
  const facts = [book.genre, languageName(book.originalLanguage), book.publishedYear].filter(Boolean).join(", ");
  return (
    <li className="flex gap-5">
      <div aria-hidden lang={book.originalLanguage} className="flex h-44 w-28 shrink-0 flex-col justify-between rounded bg-leaf p-3 font-serif text-white">
        <span className="text-2xl leading-snug">{book.titleNative ?? book.title}</span>
        <span className="text-sm">{author.nameNative ?? author.name}</span>
      </div>
      <div className="min-w-0">
        <h2 className="font-serif text-2xl font-semibold">{book.title}</h2>
        <p>{author.name}{author.birthYear && author.deathYear ? ` (${author.birthYear}–${author.deathYear})` : ""}</p>
        <p className="mt-1 text-sm text-muted">{facts}</p>
        {book.description && <p className="mt-3 leading-relaxed">{book.description}</p>}
        {book.stories.length === 0 && <p className="mt-4 text-muted">The story isn't ready yet.</p>}
        {book.stories.map(s => (
          <div key={s.language} className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link to={`/listen/${book.id}/${s.language}`} className="inline-flex min-h-11 items-center rounded bg-leaf px-5 text-white">
              Listen in {languageName(s.language)}, {minutes(s.durationMs)}
            </Link>
            <Link to={`/listen/${book.id}/${s.language}/teaser`} className="inline-flex min-h-11 items-center text-leaf underline underline-offset-2">Teaser, no spoilers</Link>
          </div>
        ))}
        <p className="mt-4 text-sm text-muted">
          {book.source.license}.{" "}
          <a href={book.source.url} target="_blank" rel="noreferrer" className="text-leaf underline underline-offset-2">Read the original text</a>
        </p>
      </div>
    </li>
  );
}
