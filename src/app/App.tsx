import { useCallback, useEffect, useState } from "react";
import type { Book } from "../shared/api.ts";

type State = { kind: "loading" } | { kind: "error" } | { kind: "ready"; books: Book[] };

const languageName = (code: string) => new Intl.DisplayNames(["en"], { type: "language" }).of(code.split("-")[0]!) ?? code;

export function App() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const load = useCallback((signal?: AbortSignal) => {
    setState({ kind: "loading" });
    fetch("/api/books", { signal })
      .then(r => (r.ok ? (r.json() as Promise<{ books: Book[] }>) : Promise.reject(new Error(String(r.status)))))
      .then(({ books }) => setState({ kind: "ready", books }))
      .catch(() => { if (!signal?.aborted) setState({ kind: "error" }); });
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    load(abort.signal);
    return () => abort.abort();
  }, [load]);

  return (
    <div className="mx-auto max-w-3xl px-5 pb-16">
      <header className="border-b border-rule py-6">
        <h1 className="font-serif text-3xl font-semibold">Ek Panna</h1>
        <p className="mt-1 text-muted">Great novels, told in your language.</p>
      </header>
      <main className="pt-8">
        {state.kind === "loading" && <Loading />}
        {state.kind === "error" && (
          <div role="alert">
            <p>We couldn't load the books. Check your connection and try again.</p>
            <button onClick={() => load()} className="mt-4 min-h-11 cursor-pointer rounded bg-leaf px-5 text-white">Try again</button>
          </div>
        )}
        {state.kind === "ready" && state.books.length === 0 && <p>No books here yet.</p>}
        {state.kind === "ready" && state.books.length > 0 && (
          <ul className="space-y-10">{state.books.map(b => <BookItem key={b.id} book={b} />)}</ul>
        )}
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
        <p className="mt-3 text-sm text-muted">
          {book.source.license}.{" "}
          <a href={book.source.url} target="_blank" rel="noreferrer" className="text-leaf underline underline-offset-2">Read the original text</a>
        </p>
      </div>
    </li>
  );
}
