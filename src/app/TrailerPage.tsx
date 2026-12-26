import { type ReactNode, useMemo, useState } from "react";
import type { ManifestScene, Trailer } from "../shared/api.ts";
import { htmlLang, languageName, originalStoryLanguage } from "../shared/languages.ts";
import { LampOut, TornLeaf } from "./art/ornaments.tsx";
import { Author } from "./Author.tsx";
import { Book, InkLine, Page, Plate, Ruled, type Way } from "./book.tsx";
import { Stage, clock } from "./Listen.tsx";
import { useReaderNav } from "./notifications.tsx";
import { shorten } from "./subtitles.ts";
import { Link, LoadError, Note, useApi, useTitle } from "./ui.tsx";
import { usePlayer } from "./usePlayer.ts";

const at = (book: string, language: string) => `/trailer/${encodeURIComponent(book)}/${language}`;

/** The languages a book has a trailer in. Nothing if it has none. */
export function Trailers({ book, languages, title = "Watch the trailer" }: { book: string; languages: string[]; title?: string }) {
  if (!languages.length) return null;
  return (
    <section aria-label={title} className="mt-6 flex flex-wrap items-center gap-x-6 font-sans text-base">
      <span>{title}:</span>{languages.map(l => <Link key={l} to={at(book, l)} className="link">{languageName(l)}</Link>)}
    </section>
  );
}

export function TrailerPage({ book, language }: { book: string; language: string }) {
  const [state, retry] = useApi<Trailer>(`/api/trailers/${encodeURIComponent(book)}/${encodeURIComponent(language)}`);
  const { news, links } = useReaderNav(at(book, language));
  const before: Way = { to: `/book/${encodeURIComponent(book)}`, label: "About this book" };
  const about = <Link to={`/book/${encodeURIComponent(book)}`} className="link">About this book</Link>;
  if (state.kind === "ready") return <Show trailer={state.data} before={before} about={about} news={news} links={links} />;
  return (
    <main>
      <Book before={before}>
        <Page head={about}>
          <p role="status">{news}</p>
          <div aria-hidden className={`mt-2 ${state.kind === "loading" ? "" : "max-lg:hidden"}`}><Plate><div className="well aspect-video" /></Plate></div>
        </Page>
        <Page quietHead head={<div className="ml-auto flex gap-6">{links}</div>}>
          <h1 className="sr-only">Trailer</h1>
          {state.kind === "loading" && <div className="mt-2"><Ruled lines={5} label="Loading the trailer" /></div>}
          {state.kind === "missing" && <Note drawing={<TornLeaf />} title={`There's no trailer in ${languageName(language)} yet`} action={<Link to={`/book/${encodeURIComponent(book)}`} className="btn">See the book</Link>}><p>The book's own page shows what you can hear now.</p></Note>}
          {state.kind === "error" && <LoadError what="this trailer" drawing={<LampOut />} retry={retry} />}
        </Page>
      </Book>
    </main>
  );
}

/** The same spread as a story: the picture facing the author and their words, and the controls below both. */
function Show({ trailer, before, about, news, links }: { trailer: Trailer; before: Way; about: ReactNode; news: ReactNode; links: ReactNode }) {
  const { book, language, pictures, durationMs, subtitles, dubbedFrom, narratorLabel } = trailer;
  const own = language === originalStoryLanguage(book.originalLanguage), title = (own && book.titleNative) || book.title;
  useTitle(`${title}, trailer`);
  const scenes = useMemo<ManifestScene[]>(() => [{ title, image: "", audio: trailer.audio, durationMs, subtitles }], [trailer]);
  const shots = useMemo(() => pictures.map((p, i) => ({ image: p.image, durationMs: (pictures[i + 1]?.startMs ?? durationMs) - p.startMs })), [trailer]);
  const lines = useMemo(() => subtitles.flatMap(shorten), [trailer]);
  const p = usePlayer(scenes), line = lines.findLast(x => x.startMs <= p.positionMs) ?? lines[0];
  const small = (dubbedFrom || trailer.sample) && (
    <div className="mt-4 font-sans text-sm text-muted">
      {dubbedFrom && <p>Dubbed from {languageName(dubbedFrom)} by AI, in a stock voice.</p>}
      {trailer.sample && <p>Sample version: placeholder pictures, and a tone in place of the voice.</p>}
    </div>
  );
  return (
    <main className="player">
      <Book before={before}>
        <Page whole head={about}>
          <p role="status">{news}</p>
          <div className="player-plate lg:my-auto"><Plate><Stage scenes={shots} index={Math.max(0, pictures.findLastIndex(x => x.startMs <= p.positionMs))} playing={p.playing} /></Plate><div className="max-lg:hidden">{small}</div></div>
        </Page>
        <Page whole folio="Trailer" quietHead head={<div className="ml-auto flex gap-6">{links}</div>}>
          <div className="player-words">
            <div className="player-author">
              <div data-travels={`portrait ${book.author.id}`} className="player-portrait"><Author name={book.author.name} narrator={book.author.narrator} level={p.level} label={narratorLabel} /></div>
              <div className="min-w-0">
                <h1 lang={own ? htmlLang(language) : "en"} className="text-xl font-semibold wrap-anywhere lg:text-2xl">{title}</h1>
                <p className="font-sans text-sm text-muted">{narratorLabel}</p>
                <p className="font-sans text-sm text-muted">Trailer, {Math.round(durationMs / 1000)} seconds</p>
              </div>
            </div>
            {p.failed ? <div className="mt-4"><LoadError what="the audio" drawing={<LampOut />} retry={p.retry} /></div> : <p lang={htmlLang(language)} className="player-line lg:min-h-[3lh]">{line?.text}</p>}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link to={`/book/${encodeURIComponent(book.id)}`} className="btn">Hear the whole story</Link>
            <Share title={title} />
          </div>
          <Trailers book={book.id} languages={trailer.languages.filter(l => l !== language)} title="Also in" />
          <div className="lg:hidden">{small}</div>
          <div className="mt-4 flex gap-6 lg:hidden">{links}</div>
        </Page>
        <div className="player-bar">
          <button type="button" onClick={p.toggle} aria-label={p.playing ? "Pause" : p.ended ? "Play again" : "Play"} className="grid size-14 shrink-0 cursor-pointer place-items-center rounded-full bg-cover text-on-cover">
            <svg viewBox="0 0 24 24" className="size-7" fill="currentColor" aria-hidden><path d={p.playing ? "M7 5H10.5V19H7ZM13.5 5H17V19H13.5Z" : "M8 5L19 12L8 19Z"} /></svg>
          </button>
          <div className="min-w-0 grow">
            <InkLine percent={p.totalMs ? Math.round((p.positionMs / p.totalMs) * 100) : 0} label="Position in the trailer" />
            <div className="mt-1 flex justify-between font-sans text-sm text-muted tabular-nums"><span>{clock(p.positionMs)}</span><span>{clock(p.totalMs)}</span></div>
          </div>
        </div>
      </Book>
    </main>
  );
}

function Share({ title }: { title: string }) {
  const [said, setSaid] = useState("");
  const share = async () => {
    const url = location.origin + location.pathname;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else { await navigator.clipboard.writeText(url); setSaid("Link copied"); }
    } catch (e) { if ((e as Error).name !== "AbortError") setSaid(`Copy this link: ${url}`); }
  };
  return <><button type="button" onClick={share} className="link">Share this trailer</button><span role="status" className="min-w-0 text-base wrap-anywhere">{said}</span></>;
}
