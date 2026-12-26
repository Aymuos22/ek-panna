import { type ReactNode, useState } from "react";
import type { Book as BookInfo, BookDetails } from "../shared/api.ts";
import { languageName } from "../shared/languages.ts";
import { Book, Page, Plate, Ruled } from "./book.tsx";
import { LanguageChoice } from "./LanguagePicker.tsx";
import { useReaderNav } from "./notifications.tsx";
import { PORTRAITS } from "./portraits.ts";
import { Trailers } from "./TrailerPage.tsx";
import { Link, LoadError, Note, useApi, useTitle } from "./ui.tsx";

/** The author faces the title page, as in a printed book. */
export function BookPage({ id }: { id: string }) {
  const [state, retry] = useApi<BookDetails>(`/api/books/${encodeURIComponent(id)}`, { remember: true });
  const { news, links } = useReaderNav(`/book/${id}`);
  const details = state.kind === "ready" ? state.data : null;
  useTitle(details?.book.title ?? null);
  return (
    <main>
      <Book>
        <Page folio="iv" head={<><Link to="/" className="link">Contents</Link><div className="flex shrink-0 gap-2 sm:gap-6 lg:hidden">{links}</div></>}>
          <p role="status">{news}</p>
          {details && <Frontispiece author={details.book.author} />}
          {state.kind === "loading" && <div aria-hidden className="mt-2 w-32 lg:mx-auto lg:mt-10 lg:w-72"><Plate><div className="aspect-6/7 bg-shade" /></Plate></div>}
        </Page>
        <Page folio="v" quietHead head={<div className="ml-auto flex gap-6">{links}</div>}>
          {!details && <h1 className="sr-only">About a book</h1>}
          {state.kind === "loading" && <div className="mt-4 lg:mt-10"><Ruled lines={8} label="Loading the book" /></div>}
          {state.kind === "missing" && <Note title="We don't have that book" action={<Link to="/" className="btn">See the contents</Link>}><p>The address may be wrong, or the book was taken out.</p></Note>}
          {state.kind === "error" && <LoadError what="this book" retry={retry} />}
          {details && <TitlePage details={details} />}
        </Page>
      </Book>
    </main>
  );
}

function Frontispiece({ author: { id, name, nameNative, birthYear, deathYear } }: { author: BookInfo["author"] }) {
  const [broken, setBroken] = useState(false);
  const portrait = broken ? undefined : PORTRAITS[id];
  const years = birthYear && deathYear ? `${birthYear}–${deathYear}` : null;
  return (
    <figure className="mt-2 flex items-end gap-4 lg:mt-10 lg:flex-col lg:items-center lg:gap-6">
      <div className="w-32 shrink-0 border border-gold p-2 lg:w-72">
        {portrait
          ? <img src={portrait.file} alt={`Portrait of ${name}`} width="433" height="505" onError={() => setBroken(true)} className="aspect-6/7 w-full object-cover" />
          : <div aria-hidden className="grid aspect-6/7 place-content-center bg-shade p-2 text-center text-base text-balance lg:p-6 lg:text-2xl">{nameNative ?? name}</div>}
      </div>
      <figcaption className="min-w-0 lg:text-center">
        <span className="block font-semibold">{name}</span>
        {years && <span className="block text-base text-muted">{years}</span>}
        {portrait && <a href={portrait.source} target="_blank" rel="noreferrer" className="link text-sm">Portrait: public domain<span className="sr-only">, see its source</span></a>}
      </figcaption>
    </figure>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => <><dt className="text-muted">{name}</dt><dd>{children}</dd></>;

function TitlePage({ details }: { details: BookDetails }) {
  const { book } = details, { author, source } = book;
  return (
    <>
      <h1 className="mt-4 text-3xl font-semibold wrap-anywhere lg:mt-10">{book.title}</h1>
      <p className="mt-2 text-muted">{book.titleNative && book.titleNative !== book.title && <><span lang={book.originalLanguage} className="text-xl">{book.titleNative}</span> · </>}{author.name}</p>
      {book.description && <p className="mt-6 max-w-prose">{book.description}</p>}
      <LanguageChoice details={details} />
      <Trailers book={book.id} languages={details.trailers} />
      <section aria-labelledby="edition" className="mt-10 border-t border-gold pt-6">
        <h2 id="edition" className="text-lg font-semibold">About the original</h2>
        <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 font-sans text-base wrap-anywhere">
          {book.publishedYear && <Fact name="First published">{book.publishedYear}</Fact>}
          <Fact name="Written in">{languageName(book.originalLanguage)}</Fact>
          {book.genre && <Fact name="Genre">{book.genre.name}</Fact>}
          <Fact name="Rights">Public domain in India since {source.freeSince}. {author.name} died in {author.deathYear}.</Fact>
        </dl>
        <a href={source.url} target="_blank" rel="noreferrer" className="link mt-2">Read the original text</a>
      </section>
    </>
  );
}
