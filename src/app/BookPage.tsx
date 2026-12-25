import type { BookDetails } from "../shared/api.ts";
import { Cover } from "./Cover.tsx";
import { languageName } from "../shared/languages.ts";
import { LanguageChoice } from "./LanguagePicker.tsx";
import { Trailers } from "./TrailerPage.tsx";
import { Link, LoadError, useApi, useTitle } from "./ui.tsx";

export function BookPage({ id }: { id: string }) {
  const [state, retry] = useApi<BookDetails>(`/api/books/${encodeURIComponent(id)}`);
  return (
    <div className="mx-auto max-w-3xl px-5 pb-16">
      <nav aria-label="Library"><Link to="/" className="inline-flex min-h-11 items-center py-3 text-leaf underline underline-offset-2">All books</Link></nav>
      {state.kind === "loading" && <div role="status" className="motion-safe:animate-pulse"><span className="sr-only">Loading the book</span><div className="h-60 w-40 rounded bg-rule" /><div className="mt-5 h-9 w-1/2 rounded bg-rule" /></div>}
      {state.kind === "missing" && <main><p>We don't have that book.</p></main>}
      {state.kind === "error" && <main><LoadError what="this book" retry={retry} /></main>}
      {state.kind === "ready" && <Details details={state.data} />}
    </div>
  );
}

function Details({ details }: { details: BookDetails }) {
  const { book } = details;
  const { author, source } = book;
  useTitle(book.title);
  return (
    <main className="sm:flex sm:gap-8">
      <Cover book={book} large />
      <div className="mt-5 min-w-0 sm:mt-0">
        <h1 className="font-serif text-3xl font-semibold">{book.title}</h1>
        <p className="mt-1 text-lg">{author.name} {author.birthYear && author.deathYear && <span className="whitespace-nowrap">({author.birthYear}–{author.deathYear})</span>}</p>
        {book.description && <p className="mt-4 max-w-prose text-lg leading-relaxed">{book.description}</p>}
        <LanguageChoice details={details} />
        <Trailers book={book.id} languages={details.trailers} />
        <dl className="mt-8 grid grid-cols-[auto_minmax(0,1fr)] wrap-anywhere gap-x-6 gap-y-2 border-t border-rule pt-5">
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
