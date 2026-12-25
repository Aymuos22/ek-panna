import type { Book } from "../shared/api.ts";
import { Cover } from "./Cover.tsx";
import { languageName } from "./languages.ts";
import { Link, LoadError, useApi } from "./ui.tsx";

const minutes = (ms: number) => `${Math.max(1, Math.round(ms / 60_000))} min`;

export function BookPage({ id }: { id: string }) {
  const [state, retry] = useApi<{ book: Book }>(`/api/books/${encodeURIComponent(id)}`);
  return (
    <div className="mx-auto max-w-3xl px-5 pb-16">
      <Link to="/" className="inline-flex min-h-11 items-center py-3 text-leaf underline underline-offset-2">All books</Link>
      {state.kind === "loading" && <div role="status" className="motion-safe:animate-pulse"><span className="sr-only">Loading the book</span><div className="h-60 w-40 rounded bg-rule" /><div className="mt-5 h-9 w-1/2 rounded bg-rule" /></div>}
      {state.kind === "missing" && <p>We don't have that book.</p>}
      {state.kind === "error" && <LoadError what="this book" retry={retry} />}
      {state.kind === "ready" && <Details book={state.data.book} />}
    </div>
  );
}

function Details({ book }: { book: Book }) {
  const { author, source } = book;
  return (
    <main className="sm:flex sm:gap-8">
      <Cover book={book} large />
      <div className="mt-5 min-w-0 sm:mt-0">
        <h1 className="font-serif text-3xl font-semibold">{book.title}</h1>
        <p className="mt-1 text-lg">{author.name} {author.birthYear && author.deathYear && <span className="whitespace-nowrap">({author.birthYear}–{author.deathYear})</span>}</p>
        <p className="mt-4 max-w-prose text-lg leading-relaxed">{book.description}</p>
        {book.stories.length === 0 && <p className="mt-6 rounded bg-rule/60 px-3 py-2">The story isn't ready yet.</p>}
        {book.stories.map(s => (
          <div key={s.language} className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link to={`/listen/${book.id}/${s.language}`} className="inline-flex min-h-12 items-center rounded bg-leaf px-6 text-white">Listen in {languageName(s.language)}, {minutes(s.durationMs)}</Link>
            <Link to={`/listen/${book.id}/${s.language}/teaser`} className="inline-flex min-h-11 items-center text-leaf underline underline-offset-2">Teaser, no spoilers</Link>
          </div>
        ))}
        <dl className="mt-8 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 border-t border-rule pt-5">
          <dt className="text-muted">First published</dt><dd>{book.publishedYear}</dd>
          <dt className="text-muted">Written in</dt><dd>{languageName(book.originalLanguage)}</dd>
          {book.genre && <><dt className="text-muted">Genre</dt><dd>{book.genre.name}</dd></>}
          <dt className="text-muted">Rights</dt><dd>Public domain in India since {source.freeSince}. {author.name} died in {author.deathYear}.</dd>
          <dt className="text-muted">Source</dt><dd><a href={source.url} target="_blank" rel="noreferrer" className="text-leaf underline underline-offset-2">Read the original text</a></dd>
        </dl>
      </div>
    </main>
  );
}
