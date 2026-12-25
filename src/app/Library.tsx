import { useDeferredValue, useEffect, useState } from "react";
import type { Book, Library as LibraryData } from "../shared/api.ts";
import { Cover } from "./Cover.tsx";
import { RequestBook } from "./RequestBook.tsx";
import { languageName } from "../shared/languages.ts";
import { Link, LoadError, replaceQuery, useApi } from "./ui.tsx";

const NONE = { q: "", genre: "", language: "" };
const fromUrl = () => { const p = new URLSearchParams(location.search); return { q: p.get("q") ?? "", genre: p.get("genre") ?? "", language: p.get("language") ?? "" }; };

export function Library() {
  const [filters, setFilters] = useState(fromUrl);
  const [query, setQuery] = useState(filters.q);
  // Wait for a pause in typing before asking the server.
  useEffect(() => { const t = setTimeout(() => setQuery(filters.q.trim()), 250); return () => clearTimeout(t); }, [filters.q]);
  useEffect(() => { replaceQuery({ ...filters, q: filters.q.trim() }); }, [filters]);
  useEffect(() => {
    const back = () => { if (location.pathname === "/") setFilters(fromUrl()); };
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, []);

  const [state, retry, busy] = useApi<LibraryData>(`/api/books?${new URLSearchParams({ q: query, genre: filters.genre, language: filters.language })}`, { keep: true });
  const dim = useDeferredValue(busy);
  const change = (part: Partial<typeof NONE>) => setFilters(f => ({ ...f, ...part }));
  const filtered = Boolean(filters.q || filters.genre || filters.language);
  const data = state.kind === "ready" ? state.data : null;

  return (
    <div className="mx-auto max-w-3xl px-5 pb-16">
      <header className="border-b border-rule py-6">
        <h1 className="font-serif text-3xl font-semibold">Ek Panna</h1>
        <p className="mt-1 text-muted">Great novels, told in your language.</p>
      </header>
      <main className="pt-6">
        <form role="search" onSubmit={e => e.preventDefault()}>
          <label htmlFor="q" className="block text-sm text-muted">Search by title or author</label>
          <input id="q" type="search" value={filters.q} onChange={e => change({ q: e.target.value })} maxLength={100} autoComplete="off" enterKeyHint="search"
            className="mt-1 min-h-12 w-full rounded border border-muted bg-white px-3 text-lg" />
          {data && (
            <>
              <div role="group" aria-label="Genre" className="mt-4 flex flex-wrap gap-2">
                {[{ id: "", name: "All genres" }, ...data.genres].map(g => (
                  <button key={g.id} type="button" aria-pressed={filters.genre === g.id} onClick={() => change({ genre: g.id })}
                    className={`min-h-11 cursor-pointer rounded-full border px-4 ${filters.genre === g.id ? "border-leaf bg-leaf text-white" : "border-muted"}`}>{g.name}</button>
                ))}
              </div>
              <label className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1"><span className="text-muted">Written in</span>
                <select value={filters.language} onChange={e => change({ language: e.target.value })} className="min-h-11 max-w-full cursor-pointer rounded border border-muted bg-white px-3">
                  <option value="">any language</option>
                  {data.languages.map(l => <option key={l} value={l}>{languageName(l)}</option>)}
                </select>
              </label>
            </>
          )}
        </form>

        <div className="mt-8" aria-busy={busy}>
          {state.kind === "loading" && <Loading />}
          {(state.kind === "error" || state.kind === "missing") && <LoadError what="the books" retry={retry} />}
          {data && (
            <>
              <p role="status" className={data.books.length ? "sr-only" : ""}>
                {data.books.length ? `${data.books.length} ${data.books.length === 1 ? "book" : "books"}` : filtered ? "No books match your search." : "No books here yet."}
              </p>
              {data.books.length === 0 && filtered && <button onClick={() => setFilters(NONE)} className="mt-4 min-h-11 cursor-pointer rounded bg-leaf px-5 text-white">Show all books</button>}
              {data.books.length === 0 && query && <div className="mt-10 border-t border-rule pt-6"><RequestBook key={query} initial={query} /></div>}
              <ul className={`divide-y divide-rule ${dim ? "opacity-60" : ""}`}>{data.books.map(b => <BookItem key={b.id} book={b} />)}</ul>
              {data.books.length > 0 && <p className="mt-6 border-t border-rule pt-4">Can't find a book? <Link to="/request" className="inline-flex min-h-11 items-center text-leaf underline underline-offset-2">Request it</Link></p>}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function Loading() {
  return (
    <div role="status" className="space-y-6 motion-safe:animate-pulse">
      <span className="sr-only">Loading books</span>
      {[1, 2, 3].map(i => (
        <div key={i} className="flex gap-4"><div className="h-36 w-24 shrink-0 rounded bg-rule" />
          <div className="grow space-y-3 pt-1"><div className="h-6 w-1/2 rounded bg-rule" /><div className="h-4 w-2/3 rounded bg-rule" /></div></div>
      ))}
    </div>
  );
}

function BookItem({ book }: { book: Book }) {
  return (
    <li>
      <Link to={`/book/${book.id}`} className="flex flex-wrap gap-4 py-5">
        <Cover book={book} />
        <span className="min-w-0 grow basis-32">
          <span className="block font-serif text-xl font-semibold">{book.title}</span>
          <span className="block">{book.author.name}</span>
          <span className="mt-1 block text-sm text-muted">{[book.genre?.name, languageName(book.originalLanguage), book.publishedYear].filter(Boolean).join(", ")}</span>
          <span className={`mt-3 block text-sm ${book.stories.length ? "font-semibold text-leaf" : "text-muted"}`}>
            {book.stories.length ? `Listen in ${book.stories.map(s => languageName(s.language)).join(", ")}` : "The story isn't ready yet"}
          </span>
        </span>
      </Link>
    </li>
  );
}
