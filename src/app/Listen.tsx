import { type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import type { Book as BookInfo, BookDetails, Manifest, ManifestScene, Part, StoryLanguage } from "../shared/api.ts";
import { htmlLang } from "../shared/languages.ts";
import { LampOut } from "./art/ornaments.tsx";
import { Author } from "./Author.tsx";
import { Book, Entry, Page, Plate, RibbonBar, Ruled, type Way } from "./book.tsx";
import { EndScreen, TeaserEnd } from "./EndScreen.tsx";
import { LanguageSelect, requestStory } from "./LanguagePicker.tsx";
import { Making } from "./Making.tsx";
import { useReaderNav } from "./notifications.tsx";
import { AFTERWORD, lastOpened } from "./pages.ts";
import { shorten } from "./subtitles.ts";
import { Link, LoadError, bookUrl, go, replaceQuery, storyUrl, useApi, useTitle } from "./ui.tsx";
import { isCovered } from "./turn.ts";
import { useInView } from "./useInView.ts";
import { usePlayer } from "./usePlayer.ts";

export const clock = (ms: number) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

/** after: the page has been turned to what follows the story. */
export function Listen({ book, language, part, after }: { book: string; language: string; part: Part; after: boolean }) {
  lastOpened.book = book;
  const [state, retry] = useApi<{ manifest: Manifest }>(storyUrl(book, language), { remember: true });
  const [details] = useApi<BookDetails>(bookUrl(book), { remember: true });
  // Arriving from another language, start at the scene the listener was on.
  const [first] = useState(() => Math.max(0, Math.floor(Number(new URLSearchParams(location.search).get("scene")) || 1) - 1));
  const scene = useRef(first);
  const pick = async (choice: StoryLanguage) => {
    if (choice.state === "can-make" || choice.state === "failed") await requestStory(book, choice.language);
    go(`/listen/${encodeURIComponent(book)}/${choice.language}${part === "teaser" ? "/teaser" : scene.current ? `?scene=${scene.current + 1}` : ""}`);
  };
  const { news, links } = useReaderNav(`/listen/${book}/${language}`);
  const before: Way = { to: `/book/${encodeURIComponent(book)}`, label: "About this book" };
  const head = {
    left: (small: ReactNode) => <><Link to={`/book/${encodeURIComponent(book)}`} className="link shrink-0">About this book</Link><div className="min-w-0 lg:hidden">{small}</div></>,
    select: details.kind === "ready" && <LanguageSelect details={details.data} value={language} onPick={pick} />,
    news, links,
  };
  if (state.kind === "ready") return <StoryPlayer head={head} before={before} atEnd={after} manifest={state.data.manifest} part={part} book={details.kind === "ready" ? details.data.book : null} first={first} onScene={i => { scene.current = i; }} />;
  return (
    <main>
      <Book before={before}>
        <Page head={head.left(head.select)}>
          <p role="status">{news}</p>
          <div aria-hidden className={`mt-2 ${state.kind === "loading" ? "" : "max-lg:hidden"}`}><Plate><div className="well aspect-video" /></Plate></div>
        </Page>
        <Page quietHead head={<div className="ml-auto flex min-w-0 items-center gap-6">{head.select}{links}</div>}>
          {state.kind === "loading" && <><h1 className="sr-only">The story</h1><div className="mt-2"><Ruled lines={5} label="Loading the story" /></div></>}
          {state.kind === "missing" && <Making book={book} language={language} onReady={retry} />}
          {state.kind === "error" && <><h1 className="sr-only">The story</h1><LoadError what="this story" drawing={<LampOut />} retry={retry} /></>}
        </Page>
      </Book>
    </main>
  );
}

type Head = { left: (small: ReactNode) => ReactNode; select: ReactNode; news: ReactNode; links: ReactNode };

/** The picture on one page, the author and their words on the other, and the controls below both. */
function StoryPlayer({ head, before, atEnd, manifest, part, book, first, onScene }: { head: Head; before: Way; atEnd: boolean; manifest: Manifest; part: Part; book: BookInfo | null; first: number; onScene: (index: number) => void }) {
  useTitle(manifest.title);
  const scenes = manifest.parts[part];
  const p = usePlayer(scenes, Math.min(first, scenes.length - 1), !atEnd);
  useEffect(() => replaceQuery({}), []); // the scene in the address has done its job
  useEffect(() => { if (part === "story") onScene(p.index); }, [part, p.index]);
  const frame = useRef<HTMLDivElement>(null);
  const [full, setFull] = useFullScreen(frame);
  const scene = scenes[p.index]!, lang = htmlLang(manifest.language);
  const lines = useMemo(() => scene.subtitles.flatMap(shorten), [scene]);
  const line = lines.findLast(x => x.startMs <= p.sceneMs) ?? lines[0];
  const base = `/listen/${manifest.bookId}/${manifest.language}`;
  const here = part === "teaser" ? `${base}/teaser` : base, next: Way = { to: here + AFTERWORD, label: part === "teaser" ? "After the teaser" : manifest.cards.length > 0 ? "Flashcards and feedback" : "Feedback and book links" };
  // When the story is over the page turns by itself. The player stays as it was for whoever turns back.
  useEffect(() => {
    if (!p.ended || atEnd) return;
    setFull(false);
    const t = setTimeout(() => go(next.to));
    return () => clearTimeout(t);
  }, [p.ended]);
  useEffect(() => { if (atEnd) { setFull(false); if (p.playing) p.toggle(); } }, [atEnd]); // nothing plays on a page without its controls
  const other = <Link to={part === "teaser" ? base : `${base}/teaser`} className="link">{part === "teaser" ? "Play the full story" : "Play the teaser"}</Link>;
  const plates = (
    <>
      {scenes.length > 1 && (
        <nav aria-label="Scenes">
          <div className="flex flex-wrap items-center justify-between gap-x-4"><h2 className="font-serif text-lg font-semibold">Plates</h2><Link to={next.to} className="link max-md:hidden">{next.label}</Link></div>
          <ol className="lg:grid lg:grid-flow-col lg:gap-x-8" style={{ gridTemplateRows: `repeat(${Math.ceil(scenes.length / 2)}, auto)`, gridAutoColumns: "minmax(0, 1fr)" }}>
            {scenes.map((x, i) => (
              <li key={x.audio}><button type="button" onClick={() => p.seek(p.starts[i]!)} aria-current={i === p.index || undefined} className="block w-full cursor-pointer">
                <Entry number={i + 1} title={x.title} lang={lang} end={clock(p.starts[i]!)} quiet current={i === p.index} />
              </button></li>
            ))}
          </ol>
        </nav>
      )}
    </>
  );
  if (atEnd) {
    const back: Way = { to: here, label: part === "teaser" ? "Back to the teaser" : "Back to the story" };
    const heads = [<><Link to={here} className="link">{back.label}</Link><div className="flex shrink-0 gap-2 sm:gap-6 lg:hidden">{head.links}</div></>, <div className="ml-auto flex gap-6">{head.links}</div>] as const;
    return <main>{part === "story" ? <EndScreen manifest={manifest} book={book} heads={heads} back={back} /> : <TeaserEnd manifest={manifest} book={book} to={base} heads={heads} back={back} />}</main>;
  }
  return (
    <main>
      <div ref={frame} data-full={full || undefined} className="player">
        <Book before={before} after={next}>
          <Page whole head={head.left(head.select)}>
            <p role="status" className="full:hidden">{head.news}</p>
            <div className={`player-plate ${scenes.length > 1 ? "" : "lg:my-auto"}`}>
              <Plate caption={<><span className="font-sans text-sm">Plate {p.index + 1}.</span> <span lang={lang}>{scene.title}</span></>}><Stage rises scenes={scenes} index={p.index} playing={p.playing} /></Plate>
            </div>
            <div className="player-list mt-4 max-lg:hidden full:hidden">{plates}</div>
          </Page>
          <Page whole folio={part === "story" ? `Scene ${p.index + 1} of ${scenes.length}` : "Teaser"} quietHead head={<div className="ml-auto flex min-w-0 items-center gap-6">{head.select}{head.links}</div>}>
            <div className="player-words">
              <div className="player-author">
                <div data-travels={book ? `portrait ${book.author.id}` : undefined} className="player-portrait"><Author name={manifest.author.name} narrator={book?.author.narrator ?? null} level={p.level} label={manifest.narratorLabel} /></div>
                <div className="min-w-0">
                  <h1 lang={lang} className="text-xl font-semibold wrap-anywhere lg:text-2xl full:sr-only">{manifest.title}</h1>
                  <p className="font-sans text-sm text-muted">{manifest.narratorLabel}</p>
                  <div className="max-lg:hidden full:hidden">{other}</div>
                </div>
              </div>
              {p.failed ? <div className="mt-4 grow"><LoadError what="the audio" drawing={<LampOut />} retry={p.retry} /></div> : <p lang={lang} data-testid="subtitle" className="player-line">{line?.text}</p>}
            </div>
            {manifest.sample && <p className="mt-4 font-sans text-sm text-muted full:hidden">Sample version: placeholder pictures, and a tone in place of the voice.</p>}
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

/** Keeps the previous picture while the new one comes. rises: each picture is a plate that stands up out of the page, hinged at its lower edge, while the one before folds away. */
export function Stage({ scenes, index, playing, rises = false }: { scenes: Pick<ManifestScene, "image" | "durationMs">[]; index: number; playing: boolean; rises?: boolean }) {
  const [shown, setShown] = useState<number[]>([index]);
  useEffect(() => { setShown(old => (old.at(-1) === index ? old : [old.at(-1)!, index])); }, [index]);
  const [covered] = useState(isCovered); // the first plate rises when the turning page has uncovered it, and else it already stands
  const box = useRef<HTMLDivElement>(null), seen = useInView(box);
  const next = scenes[index + 1]?.image, now = shown.at(-1);
  const how = (i: number) => (!rises ? "scene-in" : i !== now ? "leaf folds" : shown.length > 1 ? "leaf rises" : covered ? "leaf rises is-first" : "leaf");
  return (
    <div ref={box} className={`stage relative aspect-video ${rises ? "well" : "overflow-hidden bg-shade"} ${playing && seen ? "" : "is-paused"}`}>
      {shown.map(i => (
        <div key={i} className={`${how(i)} absolute inset-0 overflow-hidden`}>
          <img src={`/api/files/${scenes[i]!.image}`} alt="" className={`pan size-full object-cover ${i % 2 ? "pan-back" : ""}`}
            style={{ "--pan-time": `${scenes[i]!.durationMs}ms` } as React.CSSProperties} />
        </div>
      ))}
      {next && <link rel="prefetch" as="image" href={`/api/files/${next}`} />}
    </div>
  );
}
