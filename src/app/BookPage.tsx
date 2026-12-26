import { type ReactNode, useDeferredValue, useState } from "react";
import type { Book as BookInfo, BookDetails, Library } from "../shared/api.ts";
import { languageName, originalStoryLanguage } from "../shared/languages.ts";
import { Volume } from "./art/cover.tsx";
import { LampOut, Shelf } from "./art/ornaments.tsx";
import { Book, CONTENTS, InkStroke, Page, Ruled } from "./book.tsx";
import { LanguageChoice } from "./LanguagePicker.tsx";
import { useReaderNav } from "./notifications.tsx";
import { lastOpened } from "./pages.ts";
import { PORTRAITS } from "./portraits.ts";
import { TalkToAuthor } from "./TalkToAuthor.tsx";
import { Trailers } from "./TrailerPage.tsx";
import { isCovered } from "./turn.ts";
import { Link, LoadError, Note, among, bookUrl, useApi, useTitle } from "./ui.tsx";

/** The book itself and its author face the title page. */
export function BookPage({ id }: { id: string }) {
  const [state, retry] = useApi<BookDetails>(bookUrl(id), { remember: true });
  const { news, links } = useReaderNav(`/book/${id}`);
  const details = state.kind === "ready" ? state.data : null;
  // Coming from the contents most of it is known already; only the languages have to be waited for.
  const [known] = useState(() => among("/api/books?", (library: Library) => library.books.find(b => b.id === id)));
  const book = details?.book ?? (state.kind === "loading" ? known : undefined);
  useTitle(book?.title ?? null);
  if (book) lastOpened.book = id;
  // The next page is the story, in the language that is chosen or that the main button starts with, if it can be played.
  const [picked, setPicked] = useState<string>();
  const told = details?.languages.filter(l => l.state === "ready") ?? [], language = picked ?? told.find(l => l.language === originalStoryLanguage(details!.book.originalLanguage))?.language ?? told[0]?.language;
  const story = told.some(l => l.language === language) ? { to: `/listen/${encodeURIComponent(id)}/${language}`, label: `The story in ${languageName(language!)}` } : undefined;
  return (
    <main>
      <Book before={CONTENTS} after={story}>
        <Page folio="iv" head={<><Link to="/" className="link">Contents</Link><div className="flex shrink-0 gap-2 sm:gap-6 lg:hidden">{links}</div></>}>
          <p role="status">{news}</p>
          {(book || state.kind === "loading") && (
            <div className="mt-3 flex items-end gap-7 pl-1 sm:gap-10 lg:mt-14 lg:flex-col lg:items-center lg:gap-14 lg:pl-0">
              {book ? <><Volume book={book} /><Portrait author={book.author} /></> : <><div aria-hidden className="volume is-waiting" /><div aria-hidden className="grid w-28 gap-3"><InkStroke at={1} /><InkStroke at={2} className="w-3/5" /></div></>}
            </div>
          )}
        </Page>
        <Page folio="v" quietHead head={<div className="ml-auto flex gap-6">{links}</div>}>
          {!book && <h1 className="sr-only">About a book</h1>}
          {!book && state.kind === "loading" && <div className="mt-6 lg:mt-10"><Ruled lines={8} label="Loading the book" /></div>}
          {state.kind === "missing" && <Note drawing={<Shelf />} title="We don't have that book" action={<Link to="/" className="btn">See the contents</Link>}><p>The address may be wrong, or the book was taken out.</p></Note>}
          {state.kind === "error" && <LoadError what="this book" drawing={<LampOut />} retry={retry} />}
          {book && <TitlePage book={book} details={details} onPick={setPicked} />}
        </Page>
      </Book>
    </main>
  );
}

function Portrait({ author: { id, name, nameNative, birthYear, deathYear } }: { author: BookInfo["author"] }) {
  const [broken, setBroken] = useState(false);
  const portrait = broken ? undefined : PORTRAITS[id];
  const years = birthYear && deathYear ? `${birthYear}–${deathYear}` : null;
  return (
    <figure className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end sm:gap-5">
      <div data-travels={`portrait ${id}`} className="w-18 shrink-0 border border-gold p-1 sm:w-24 lg:w-28">
        {portrait
          ? <img src={portrait.file} alt={`Portrait of ${name}`} width="433" height="505" onError={() => setBroken(true)} className="aspect-6/7 w-full object-cover" />
          : <div aria-hidden className="grid aspect-6/7 place-content-center bg-shade text-center text-sm text-balance wrap-anywhere">{nameNative ?? name}</div>}
      </div>
      <figcaption className="min-w-0">
        <span className="block font-semibold">{name}</span>
        {years && <span className="block text-base text-muted">{years}</span>}
        {portrait && <a href={portrait.source} target="_blank" rel="noreferrer" className="link text-sm">Portrait: public domain<span className="sr-only">, see its source</span></a>}
      </figcaption>
    </figure>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => <><dt className="text-muted">{name}</dt><dd>{children}</dd></>;

function TitlePage({ book, details, onPick }: { book: BookInfo; details: BookDetails | null; onPick: (language: string) => void }) {
  const { author, source } = book;
  const lower = useDeferredValue(details, isCovered() ? null : details);
  return (
    <>
      <h1 data-travels={`title ${book.id}`} className="mt-6 self-start text-3xl font-semibold wrap-anywhere lg:mt-8">{book.title}</h1>
      <p className="mt-2 text-muted">{book.titleNative && book.titleNative !== book.title && <><span lang={book.originalLanguage} className="text-xl">{book.titleNative}</span> · </>}{author.name}</p>
      {book.description && <p className="mt-6 max-w-prose">{book.description}</p>}
      {/* How much room the languages need isn't known before they are here, so nothing is put below them until then. */}
      {!details && <div className="mt-8"><Ruled lines={5} label="Loading the languages" /></div>}
      {lower && <><LanguageChoice details={lower} onPick={onPick} /><Trailers book={book.id} languages={lower.trailers} />
      <TalkToAuthor book={book} className="mt-10" spoils />
      <section aria-labelledby="edition" className="mt-10 border-t border-gold pt-6">
        <h2 id="edition" className="text-lg font-semibold">About the original</h2>
        <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 font-sans text-base wrap-anywhere">
          {book.publishedYear && <Fact name="First published">{book.publishedYear}</Fact>}
          <Fact name="Written in">{languageName(book.originalLanguage)}</Fact>
          {book.genre && <Fact name="Genre">{book.genre.name}</Fact>}
          <Fact name="Rights">Public domain in India since {source.freeSince}. {author.name} died in {author.deathYear}.</Fact>
        </dl>
        <a href={source.url} target="_blank" rel="noreferrer" className="link mt-2">Read the original text</a>
      </section></>}
    </>
  );
}
