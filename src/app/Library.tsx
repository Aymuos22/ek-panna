import { useEffect, useRef, useState } from "react";
import type { Book as BookInfo, Library as LibraryData } from "../shared/api.ts";
import { languageName, originalStoryLanguage } from "../shared/languages.ts";
import { SmallCover } from "./art/cover.tsx";
import { EmptyBook, Frontispiece, LampOut, Ornament, Shelf } from "./art/ornaments.tsx";
import { Book, Entry, InkStroke, Page, PartHeading, Tabs } from "./book.tsx";
import { minutes } from "./LanguagePicker.tsx";
import { RequestBook } from "./RequestBook.tsx";
import { lastOpened } from "./pages.ts";
import { useReaderNav } from "./notifications.tsx";
import { Link, LoadError, Note, replaceQuery, useApi } from "./ui.tsx";

const NONE = { q: "", genre: "", language: "" };
const fromUrl = () => { const p = new URLSearchParams(location.search); return { q: p.get("q") ?? "", genre: p.get("genre") ?? "", language: p.get("language") ?? "" }; };
type Choice = { id: string; name: string };

/** The contents page: genres are parts, books are chapters. The search and the filters are its index. */
export function Library() {
  const [filters, setFilters] = useState(fromUrl);
  const [query, setQuery] = useState(filters.q);
  const search = useRef<HTMLInputElement>(null);
  const { news, links, unread } = useReaderNav("/");
  // Wait for a pause in typing before asking the server.
  useEffect(() => { const t = setTimeout(() => setQuery(filters.q.trim()), 250); return () => clearTimeout(t); }, [filters.q]);
  useEffect(() => { replaceQuery({ ...filters, q: filters.q.trim() }); }, [filters]);
  useEffect(() => {
    const back = () => { if (location.pathname === "/") setFilters(fromUrl()); };
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, []);

  const [state, retry, busy] = useApi<LibraryData>(`/api/books?${new URLSearchParams({ q: query, genre: filters.genre, language: filters.language })}`, { keep: true, remember: true });
  const [waited] = useState(state.kind === "loading"); // what was waited for comes up like ink
  const change = (part: Partial<typeof NONE>) => setFilters(f => ({ ...f, ...part }));
  const filtered = Boolean(filters.q || filters.genre || filters.language);
  const data = state.kind === "ready" ? state.data : null;
  const parts: Choice[] = [{ id: "", name: "All parts" }, ...(data?.genres ?? [])];
  const languages: Choice[] = [{ id: "", name: "Any language" }, ...(data?.languages ?? []).map(l => ({ id: l, name: languageName(l) })).sort((a, b) => a.name.localeCompare(b.name))];

  const ordered = data ? inParts(data).flatMap(p => p.books) : [], next = ordered.find(b => b.id === lastOpened.book) ?? ordered[0];
  return (
    <main className="pb-16 lg:pb-0">
      <Book restart={JSON.stringify([query, filters.genre, filters.language])} after={next && { to: `/book/${next.id}`, label: next.title }}>
        <Page folio="ii" head={<><span role="status" className="min-w-0">{news}</span><div className="flex shrink-0 gap-2 sm:gap-6 lg:hidden">{links}</div></>}>
          <div>
            <div className="flex gap-5 sm:gap-8">
              <Frontispiece />
              <div className="min-w-0"><h1 className="text-3xl font-semibold">KITABE</h1><p className="mt-2 text-muted">Great novels, told in your language.</p></div>
            </div>
            <hr className="my-4 border-gold lg:my-6 low:my-4" />
            <h2 className="mb-2 text-xl font-semibold max-lg:sr-only">Index</h2>
            <form role="search" onSubmit={e => { e.preventDefault(); search.current?.blur(); }}>
              <label className="block text-sm text-muted">Search by title or author
                <input ref={search} type="search" value={filters.q} onChange={e => change({ q: e.target.value })} maxLength={100} autoComplete="off" enterKeyHint="search" className="field mt-1 text-ink" />
              </label>
              <div className="mt-4 grid grid-cols-2 gap-4 lg:hidden">
                <Pick label="Part" choices={parts} value={filters.genre} onPick={genre => change({ genre })} />
                <Pick label="Written in" choices={languages} value={filters.language} onPick={language => change({ language })} />
              </div>
              <div className="mt-6 grid grid-cols-2 gap-8 max-lg:hidden">
                <IndexList waiting={state.kind === "loading"} label="Parts" choices={parts} value={filters.genre} onPick={genre => change({ genre })} />
                <IndexList waiting={state.kind === "loading"} label="Written in" choices={languages} value={filters.language} onPick={language => change({ language })} />
              </div>
            </form>
          </div>
        </Page>

        <Page folio="iii" quietHead head={<div className="ml-auto flex gap-6">{links}</div>}>
          <h2 className="mt-2 text-2xl font-semibold lg:mt-0 lg:pt-1 lg:leading-13">Contents</h2>
          <div aria-busy={busy} className={`results mt-5 lg:mt-7 ${waited ? "was-waiting" : ""}`}>
            {state.kind === "loading" && <Waiting />}
            {(state.kind === "error" || state.kind === "missing") && <LoadError what="the books" drawing={<LampOut />} retry={retry} />}
            {data && (
              <>
                <p role="status" className="sr-only">{data.books.length ? `${data.books.length} ${data.books.length === 1 ? "book" : "books"}` : "No books"}</p>
                {data.books.length > 0 && <Parts data={data} />}
                {data.books.length === 0 && (
                  <Note drawing={filtered ? <Shelf /> : <EmptyBook />} title={filtered ? "No books match your search" : "No books here yet"} action={filtered && <button type="button" onClick={() => setFilters(NONE)} className="btn">Show all books</button>}>
                    <p>{filtered ? "Try another spelling, or look in every part and language." : "The first ones are being prepared. You can ask for one you'd like to hear."}</p>
                  </Note>
                )}
                {data.books.length === 0 && query && <div className="mt-8"><RequestBook key={query} initial={query} /></div>}
                {!(data.books.length === 0 && query) && <p className="mt-6 flex flex-wrap items-center gap-x-2 font-sans text-base">Can't find a book? <Link to="/request" className="link">Request it</Link></p>}
              </>
            )}
          </div>
        </Page>
      </Book>
      <Tabs items={[
        { label: "Contents", to: "/", current: true },
        { label: "Search", onSelect: () => { search.current?.scrollIntoView({ block: "center" }); search.current?.focus(); } },
        { label: <>My requests{unread > 0 && <span className="font-semibold text-ribbon"> ({unread}<span className="sr-only"> new</span>)</span>}</>, to: "/requests" },
      ]} />
    </main>
  );
}

function Pick({ label, choices, value, onPick }: { label: string; choices: Choice[]; value: string; onPick: (id: string) => void }) {
  return (
    <label className="block min-w-0 text-sm text-muted">{label}
      <select value={value} onChange={e => onPick(e.target.value)} className="field mt-1 text-ink">{choices.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
    </label>
  );
}

function IndexList({ label, choices, value, waiting, onPick }: { label: string; waiting: boolean; choices: Choice[]; value: string; onPick: (id: string) => void }) {
  return (
    <div role="group" aria-label={label}>
      <h3 className="border-b border-gold pb-2 text-base font-semibold">{label}</h3>
      <ul>
        {choices.map(c => (
          <li key={c.id}>
            <button type="button" aria-pressed={c.id === value} onClick={() => onPick(c.id)} className={`relative min-h-12 w-full cursor-pointer text-left low:min-h-11 ${c.id === value ? "font-semibold text-cover" : "hover:underline hover:underline-offset-4"}`}>
              {c.id === value && <span aria-hidden className="ribbon absolute top-3 -left-4" />}{c.name}
            </button>
          </li>
        ))}
        {waiting && [0, 1, 2].map(i => <li key={i} aria-hidden className="grid h-12 items-center"><InkStroke at={i + 2} className="w-2/3" /></li>)}
      </ul>
    </div>
  );
}

/** The contents before they are known: the same lines in the same places, being written. */
function Waiting() {
  return (
    <div role="status" className="space-y-8"><span className="sr-only">Loading books</span>
      {[1, 2, 2].map((books, part) => (
        <div key={part} aria-hidden>
          <div className="flex h-10.25 items-center border-b border-gold"><InkStroke at={part * 3} className="w-1/2" /></div>
          <div className="mt-2">{Array.from({ length: books }, (_, i) => (
            <div key={i} className="chapter"><span className="small-cover is-waiting" /><div className="grid gap-4"><InkStroke at={part * 3 + i + 1} /><InkStroke at={part * 3 + i + 2} className="w-3/5" /></div></div>
          ))}</div>
        </div>
      ))}
    </div>
  );
}

const inParts = ({ books, genres }: LibraryData) => [...genres.map((g, i) => ({ key: g.id, number: i + 1, name: g.name, books: books.filter(b => b.genre?.id === g.id) })),
  { key: "", number: genres.length + 1, name: "Other books", books: books.filter(b => !genres.some(g => g.id === b.genre?.id)) }].filter(p => p.books.length);

function Parts({ data }: { data: LibraryData }) {
  const parts = inParts(data), order = parts.flatMap(p => p.books);
  return (
    <div className="space-y-8">
      {parts.map(p => (
        <section key={p.key} aria-label={p.name}>
          <PartHeading number={p.number} ornament={<Ornament genre={p.key} />}>{p.name}</PartHeading>
          <ol className="mt-2">{p.books.map(b => <li key={b.id}><Chapter book={b} number={order.indexOf(b) + 1} /></li>)}</ol>
        </section>
      ))}
    </div>
  );
}

function Chapter({ book, number }: { book: BookInfo; number: number }) {
  const { stories, author } = book;
  const story = stories.find(s => s.language === originalStoryLanguage(book.originalLanguage)) ?? stories[0];
  return (
    <Link to={`/book/${book.id}`} className="chapter group">
      <SmallCover book={book} />
      <Entry number={number} title={<span data-travels={`title ${book.id}`} className="inline-block group-hover:underline group-hover:decoration-1 group-hover:underline-offset-4">{book.title}</span>} end={story ? minutes(story.durationMs) : "Not told yet"} quiet={!story}>
        <span className="block">{author.name}</span>
        {book.titleNative && book.titleNative !== book.title && <><span lang={book.originalLanguage} className="text-base/5">{book.titleNative}</span> · </>}
        {[languageName(book.originalLanguage), book.publishedYear].filter(Boolean).join(", ")}
        {stories.length > 0 && <span className="block">Listen in {stories.map(s => languageName(s.language)).join(", ")}</span>}
      </Entry>
    </Link>
  );
}
