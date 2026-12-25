import { type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import type { Book as BookInfo, BookDetails, Manifest, ManifestScene, Part, StoryLanguage } from "../shared/api.ts";
import { htmlLang } from "../shared/languages.ts";
import { Author } from "./Author.tsx";
import { Book, Entry, Page, Plate, RibbonBar, Ruled } from "./book.tsx";
import { Arrive, BookLinks, EndScreen } from "./EndScreen.tsx";
import { LanguageSelect, requestStory } from "./LanguagePicker.tsx";
import { Making } from "./Making.tsx";
import { useReaderNav } from "./notifications.tsx";
import { shorten } from "./subtitles.ts";
import { Link, LoadError, go, replaceQuery, useApi, useTitle } from "./ui.tsx";
import { usePlayer } from "./usePlayer.ts";

export const clock = (ms: number) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export function Listen({ book, language, part }: { book: string; language: string; part: Part }) {
  const [state, retry] = useApi<{ manifest: Manifest }>(`/api/stories/${encodeURIComponent(book)}/${encodeURIComponent(language)}`);
  const [details] = useApi<BookDetails>(`/api/books/${encodeURIComponent(book)}`);
  // Arriving from another language, start at the scene the listener was on.
  const [first] = useState(() => Math.max(0, Math.floor(Number(new URLSearchParams(location.search).get("scene")) || 1) - 1));
  const scene = useRef(first);
  const pick = async (choice: StoryLanguage) => {
    if (choice.state === "can-make" || choice.state === "failed") await requestStory(book, choice.language);
    go(`/listen/${encodeURIComponent(book)}/${choice.language}${part === "teaser" ? "/teaser" : scene.current ? `?scene=${scene.current + 1}` : ""}`);
  };
  const { news, links } = useReaderNav(`/listen/${book}/${language}`);
  const head = {
    left: (small: ReactNode) => <><Link to={`/book/${encodeURIComponent(book)}`} className="link shrink-0">About this book</Link><div className="min-w-0 lg:hidden">{small}</div></>,
    select: details.kind === "ready" && <LanguageSelect details={details.data} value={language} onPick={pick} />,
    news, links,
  };
  if (state.kind === "ready") return <StoryPlayer head={head} manifest={state.data.manifest} part={part} book={details.kind === "ready" ? details.data.book : null} first={first} onScene={i => { scene.current = i; }} />;
  return (
    <main>
      <Book>
        <Page head={head.left(head.select)}>
          <p role="status">{news}</p>
          <div aria-hidden className={`mt-2 ${state.kind === "loading" ? "" : "max-lg:hidden"}`}><Plate><div className="aspect-video bg-shade" /></Plate></div>
        </Page>
        <Page quietHead head={<div className="ml-auto flex min-w-0 items-center gap-6">{head.select}{links}</div>}>
          {state.kind === "loading" && <><h1 className="sr-only">The story</h1><div className="mt-2"><Ruled lines={5} label="Loading the story" /></div></>}
          {state.kind === "missing" && <Making book={book} language={language} onReady={retry} />}
          {state.kind === "error" && <><h1 className="sr-only">The story</h1><LoadError what="this story" retry={retry} /></>}
        </Page>
      </Book>
    </main>
  );
}

type Head = { left: (small: ReactNode) => ReactNode; select: ReactNode; news: ReactNode; links: ReactNode };

/** The picture on one page, the author and their words on the other, and the controls below both. */
function StoryPlayer({ head, manifest, part, book, first, onScene }: { head: Head; manifest: Manifest; part: Part; book: BookInfo | null; first: number; onScene: (index: number) => void }) {
  useTitle(manifest.title);
  const scenes = manifest.parts[part];
  const p = usePlayer(scenes, Math.min(first, scenes.length - 1));
  useEffect(() => replaceQuery({}), []); // the scene in the address has done its job
  useEffect(() => { if (part === "story") onScene(p.index); }, [part, p.index]);
  const [atEnd, setAtEnd] = useState(false); // stays open if the listener goes back to a scene
  const frame = useRef<HTMLDivElement>(null);
  const [full, setFull] = useFullScreen(frame);
  useEffect(() => { if (p.ended) { setFull(false); setAtEnd(true); } }, [p.ended]);
  const scene = scenes[p.index]!, lang = htmlLang(manifest.language);
  const lines = useMemo(() => scene.subtitles.flatMap(shorten), [scene]);
  const line = lines.findLast(x => x.startMs <= p.sceneMs) ?? lines[0];
  const base = `/listen/${manifest.bookId}/${manifest.language}`;
  const other = <Link to={part === "teaser" ? base : `${base}/teaser`} className="link">{part === "teaser" ? "Play the full story" : "Play the teaser"}</Link>;
  const plates = (
    <>
      {scenes.length > 1 && (
        <nav aria-label="Scenes">
          <h2 className="font-serif text-lg font-semibold">Plates</h2>
          <ol>
            {scenes.map((x, i) => (
              <li key={x.audio}><button type="button" onClick={() => p.seek(p.starts[i]!)} aria-current={i === p.index || undefined} className="block w-full cursor-pointer">
                <Entry number={i + 1} title={x.title} lang={lang} end={clock(p.starts[i]!)} quiet current={i === p.index} />
              </button></li>
            ))}
          </ol>
        </nav>
      )}
      {scenes.length > 1 && !atEnd && <button type="button" onClick={() => setAtEnd(true)} className="link mt-2 self-start text-left">Skip to {manifest.cards.length > 0 ? "the flashcards, feedback" : "feedback"} and book links</button>}
    </>
  );
  return (
    <main>
      <div ref={frame} data-full={full || undefined} className="player">
        <Book>
          <Page head={head.left(head.select)}>
            <p role="status" className="full:hidden">{head.news}</p>
            <div className="player-plate">
              <Plate caption={<><span className="font-sans text-sm">Plate {p.index + 1}.</span> <span lang={lang}>{scene.title}</span></>}><Stage scenes={scenes} index={p.index} playing={p.playing} /></Plate>
            </div>
            <div className="mt-6 max-lg:hidden full:hidden">{plates}</div>
          </Page>
          <Page folio={part === "story" ? `Scene ${p.index + 1} of ${scenes.length}` : "Teaser"} quietHead head={<div className="ml-auto flex min-w-0 items-center gap-6">{head.select}{head.links}</div>}>
            <div className="player-words">
              <div className="player-author">
                <div className="player-portrait"><Author name={manifest.author.name} narrator={book?.author.narrator ?? null} level={p.level} label={manifest.narratorLabel} /></div>
                <div className="min-w-0">
                  <h1 lang={lang} className="text-xl font-semibold wrap-anywhere lg:text-2xl full:sr-only">{manifest.title}</h1>
                  <p className="font-sans text-sm text-muted">{manifest.narratorLabel}</p>
                  <div className="max-lg:hidden full:hidden">{other}</div>
                </div>
              </div>
              {p.failed ? <div className="mt-4 grow"><LoadError what="the audio" retry={p.retry} /></div> : <p lang={lang} data-testid="subtitle" className="player-line">{line?.text}</p>}
            </div>
            {manifest.sample && <p className="mt-4 border-t border-gold pt-4 font-sans text-sm text-muted full:hidden">Sample version: placeholder pictures, and a tone in place of the voice.</p>}
            <div className="mt-4 flex flex-col lg:hidden full:hidden"><div className="mb-2 flex flex-wrap justify-between gap-x-6">{other}<div className="flex gap-6">{head.links}</div></div>{plates}</div>
          </Page>
          <div className="player-bar">
            <button type="button" onClick={p.toggle} aria-label={p.playing ? "Pause" : p.ended ? "Play again" : "Play"} className="grid size-14 shrink-0 cursor-pointer place-items-center rounded-full bg-cover text-on-cover">
              <svg viewBox="0 0 24 24" className="size-7" fill="currentColor" aria-hidden><path d={p.playing ? "M7 5H10.5V19H7ZM13.5 5H17V19H13.5Z" : "M8 5L19 12L8 19Z"} /></svg>
            </button>
            <div className="min-w-0 grow">
              <RibbonBar value={p.positionMs} max={p.totalMs} marks={p.starts.slice(1)} label="Position in the story" text={`${clock(p.positionMs)} of ${clock(p.totalMs)}`} onSeek={p.seek} />
              <div className="flex justify-between font-sans text-sm text-muted tabular-nums"><span>{clock(p.positionMs)}</span><span>{clock(p.totalMs)}</span></div>
            </div>
            <button type="button" onClick={() => setFull(!full)} className="flex min-h-12 min-w-12 shrink-0 cursor-pointer items-center justify-center gap-2 text-sm text-cover">
              <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d={full ? "M9 4V9H4M20 9H15V4M15 20V15H20M4 15H9V20" : "M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15"} /></svg>
              <span className="max-lg:sr-only">{full ? "Leave full screen" : "Full screen"}</span>
            </button>
          </div>
        </Book>
      </div>

      {atEnd && (
        <div inert={full} className="lg:bg-shade lg:px-6 lg:pb-6">
          <div className="mx-auto max-w-3xl bg-paper px-5 pb-16 lg:px-18">
            <Arrive>
              {part === "story" ? <EndScreen manifest={manifest} book={book} /> : (
                <div className="space-y-12 pt-8">
                  <Link to={base} className="btn">Play the full story</Link>
                  {book && <BookLinks book={book} language={manifest.language} />}
                </div>
              )}
            </Arrive>
          </div>
        </div>
      )}
    </main>
  );
}

/** Fills the window by itself, and asks the browser for the whole screen where it allows that (an iPhone doesn't). */
function useFullScreen(frame: RefObject<HTMLElement | null>): [boolean, (on: boolean) => void] {
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!full) return;
    const left = () => { if (!document.fullscreenElement) setFull(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    document.addEventListener("fullscreenchange", left);
    addEventListener("keydown", key);
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.removeEventListener("fullscreenchange", left);
      removeEventListener("keydown", key);
      document.documentElement.style.overflow = "";
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, [full]);
  return [full, on => { setFull(on); if (on) void frame.current?.requestFullscreen?.().catch(() => {}); }];
}

/** Keeps the previous picture underneath while the new one fades in. */
export function Stage({ scenes, index, playing }: { scenes: Pick<ManifestScene, "image" | "durationMs">[]; index: number; playing: boolean }) {
  const [shown, setShown] = useState<number[]>([index]);
  useEffect(() => { setShown(old => (old.at(-1) === index ? old : [old.at(-1)!, index])); }, [index]);
  const next = scenes[index + 1]?.image;
  return (
    <div className={`stage relative aspect-video overflow-hidden bg-shade ${playing ? "" : "is-paused"}`}>
      {shown.map(i => (
        <div key={i} className="scene-in absolute inset-0">
          <img src={`/api/files/${scenes[i]!.image}`} alt="" className={`pan size-full object-cover ${i % 2 ? "pan-back" : ""}`}
            style={{ "--pan-time": `${scenes[i]!.durationMs}ms` } as React.CSSProperties} />
        </div>
      ))}
      {next && <link rel="prefetch" as="image" href={`/api/files/${next}`} />}
    </div>
  );
}
