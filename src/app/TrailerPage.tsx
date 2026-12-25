import { useMemo, useState } from "react";
import type { ManifestScene, Trailer } from "../shared/api.ts";
import { htmlLang, languageName, originalStoryLanguage } from "../shared/languages.ts";
import { Author } from "./Author.tsx";
import { Stage, clock } from "./Listen.tsx";
import { Link, LoadError, useApi, useTitle } from "./ui.tsx";
import { usePlayer } from "./usePlayer.ts";

const link = "inline-flex min-h-11 items-center text-leaf underline underline-offset-2";
const at = (book: string, language: string) => `/trailer/${encodeURIComponent(book)}/${language}`;

/** The languages a book has a trailer in. Nothing if it has none. */
export function Trailers({ book, languages, title = "Watch the trailer" }: { book: string; languages: string[]; title?: string }) {
  if (!languages.length) return null;
  return (
    <section aria-label={title} className="mt-6 flex flex-wrap items-center gap-x-5">
      <span>{title}:</span>{languages.map(l => <Link key={l} to={at(book, l)} className={link}>{languageName(l)}</Link>)}
    </section>
  );
}

export function TrailerPage({ book, language }: { book: string; language: string }) {
  const [state, retry] = useApi<Trailer>(`/api/trailers/${encodeURIComponent(book)}/${encodeURIComponent(language)}`);
  return (
    <main className="mx-auto max-w-3xl px-5 pb-16">
      <nav aria-label="Book"><Link to={`/book/${encodeURIComponent(book)}`} className={`${link} my-1.5`}>About this book</Link></nav>
      {state.kind === "loading" && <div role="status" className="motion-safe:animate-pulse"><span className="sr-only">Loading the trailer</span><div className="h-8 w-2/3 rounded bg-rule" /><div className="mt-4 aspect-video rounded bg-rule" /></div>}
      {state.kind === "missing" && <h1 className="font-serif text-2xl font-semibold">There's no trailer in {languageName(language)} yet</h1>}
      {state.kind === "error" && <LoadError what="this trailer" retry={retry} />}
      {state.kind === "ready" && <Show trailer={state.data} />}
    </main>
  );
}

function Show({ trailer }: { trailer: Trailer }) {
  const { book, language, pictures, durationMs, subtitles, dubbedFrom, narratorLabel } = trailer;
  const own = language === originalStoryLanguage(book.originalLanguage), title = (own && book.titleNative) || book.title;
  useTitle(`${title}, trailer`);
  const scenes = useMemo<ManifestScene[]>(() => [{ title, image: "", audio: trailer.audio, durationMs, subtitles }], [trailer]);
  const shots = useMemo(() => pictures.map((p, i) => ({ image: p.image, durationMs: (pictures[i + 1]?.startMs ?? durationMs) - p.startMs })), [trailer]);
  const p = usePlayer(scenes), line = subtitles.findLast(x => x.startMs <= p.positionMs) ?? subtitles[0];
  return (
    <>
      <h1 lang={own ? htmlLang(language) : "en"} className="font-serif text-2xl font-semibold">{title}</h1>
      <p className="mt-1 text-muted">{book.author.name} · Trailer, {Math.round(durationMs / 1000)} seconds</p>
      {trailer.sample && <p className="mt-3 rounded bg-rule/60 px-3 py-2 text-sm">Sample version: placeholder pictures, and a tone in place of the voice.</p>}
      <Stage scenes={shots} index={Math.max(0, pictures.findLastIndex(x => x.startMs <= p.positionMs))} playing={p.playing} />
      <div className="mt-4 flex flex-wrap items-start gap-4">
        <figure className="w-28 shrink-0 sm:w-36">
          <div className="overflow-hidden rounded"><Author name={book.author.name} narrator={book.author.narrator} level={p.level} label={narratorLabel} /></div>
          <figcaption className="mt-1 text-xs leading-snug text-muted">{narratorLabel}</figcaption>
        </figure>
        <p lang={htmlLang(language)} className="min-h-36 min-w-0 grow basis-40 font-serif text-xl leading-relaxed sm:text-2xl sm:leading-relaxed">{line?.text}</p>
      </div>
      {p.failed && <div className="mt-4"><LoadError what="the audio" retry={p.retry} /></div>}
      <div className="mt-2 flex items-center gap-4 border-t border-rule py-3">
        <button onClick={p.toggle} aria-label={p.playing ? "Pause" : p.ended ? "Play again" : "Play"} className="grid size-14 shrink-0 cursor-pointer place-items-center rounded-full bg-leaf text-white">
          <svg viewBox="0 0 24 24" className="size-7" fill="currentColor" aria-hidden><path d={p.playing ? "M7 5H10.5V19H7ZM13.5 5H17V19H13.5Z" : "M8 5L19 12L8 19Z"} /></svg>
        </button>
        <progress value={p.positionMs} max={p.totalMs} aria-label="Position in the trailer" className="h-2 min-w-0 grow accent-leaf" />
        <span className="text-sm tabular-nums text-muted">{clock(p.positionMs)}</span>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
        <Link to={`/book/${encodeURIComponent(book.id)}`} className="inline-flex min-h-12 items-center rounded bg-leaf px-6 text-white">Hear the whole story</Link>
        <Share title={title} />
      </div>
      {dubbedFrom && <p className="mt-4 text-sm text-muted">Dubbed from {languageName(dubbedFrom)} by AI, in a stock voice.</p>}
      <Trailers book={book.id} languages={trailer.languages.filter(l => l !== language)} title="Also in" />
    </>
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
  return <><button onClick={share} className={`${link} cursor-pointer`}>Share this trailer</button><span role="status" className="min-w-0 wrap-anywhere">{said}</span></>;
}
