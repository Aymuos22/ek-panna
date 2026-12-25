import { useEffect, useRef, useState } from "react";
import type { Book, BookDetails, Manifest, ManifestScene, Part, StoryLanguage } from "../shared/api.ts";
import { htmlLang } from "../shared/languages.ts";
import { Author } from "./Author.tsx";
import { Arrive, BookLinks, EndScreen } from "./EndScreen.tsx";
import { LanguageSelect, requestStory } from "./LanguagePicker.tsx";
import { Making } from "./Making.tsx";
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
  return (
    <div className="mx-auto max-w-3xl px-5 pb-16">
      <nav aria-label="Book and language" className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 py-1.5">
        <Link to={`/book/${encodeURIComponent(book)}`} className="inline-flex min-h-11 items-center text-leaf underline underline-offset-2">About this book</Link>
        {details.kind === "ready" && <LanguageSelect details={details.data} value={language} onPick={pick} />}
      </nav>
      {state.kind === "loading" && (
        <div role="status" className="motion-safe:animate-pulse"><span className="sr-only">Loading the story</span>
          <div className="h-8 w-2/3 rounded bg-rule" /><div className="mt-4 aspect-video rounded bg-rule" /></div>
      )}
      {state.kind === "missing" && <Making book={book} language={language} onReady={retry} />}
      {state.kind === "error" && <main><LoadError what="this story" retry={retry} /></main>}
      {state.kind === "ready" && <StoryPlayer manifest={state.data.manifest} part={part} book={details.kind === "ready" ? details.data.book : null} first={first} onScene={i => { scene.current = i; }} />}
    </div>
  );
}

function StoryPlayer({ manifest, part, book, first, onScene }: { manifest: Manifest; part: Part; book: Book | null; first: number; onScene: (index: number) => void }) {
  useTitle(manifest.title);
  const scenes = manifest.parts[part];
  const p = usePlayer(scenes, Math.min(first, scenes.length - 1));
  useEffect(() => replaceQuery({}), []); // the scene in the address has done its job
  useEffect(() => { if (part === "story") onScene(p.index); }, [part, p.index]);
  const [atEnd, setAtEnd] = useState(false); // stays open if the listener goes back to a scene
  useEffect(() => { if (p.ended) setAtEnd(true); }, [p.ended]);
  const scene = scenes[p.index]!;
  const line = scene.subtitles.findLast(x => x.startMs <= p.sceneMs) ?? scene.subtitles[0];
  const base = `/listen/${manifest.bookId}/${manifest.language}`;
  return (
    <main>
      <h1 lang={htmlLang(manifest.language)} className="font-serif text-2xl font-semibold">{manifest.title}</h1>
      <p className="mt-1 text-muted">
        {part === "teaser" ? "Teaser" : manifest.author.name}{" · "}
        <Link to={part === "teaser" ? base : `${base}/teaser`} className="text-leaf underline underline-offset-2">{part === "teaser" ? "Play the full story" : "Play the teaser"}</Link>
      </p>
      {manifest.sample && <p className="mt-3 rounded bg-rule/60 px-3 py-2 text-sm">Sample version: placeholder pictures, and a tone in place of the voice.</p>}

      <Stage scenes={scenes} index={p.index} playing={p.playing} />
      <div className="mt-4 flex flex-wrap items-start gap-4">
        <figure className="w-28 shrink-0 sm:w-36">
          <div className="overflow-hidden rounded"><Author name={manifest.author.name} narrator={book?.author.narrator ?? null} level={p.level} label={manifest.narratorLabel} /></div>
          <figcaption className="mt-1 text-xs leading-snug text-muted">{manifest.narratorLabel}</figcaption>
        </figure>
        <p lang={htmlLang(manifest.language)} data-testid="subtitle" className="min-h-36 min-w-0 grow basis-40 font-serif text-xl leading-relaxed sm:text-2xl sm:leading-relaxed">{line?.text}</p>
      </div>

      {p.failed && <div className="mt-4"><LoadError what="the audio" retry={p.retry} /></div>}
      <div className="sticky bottom-0 -mx-5 mt-2 flex items-center gap-4 border-t border-rule bg-page px-5 py-3">
        <button onClick={p.toggle} aria-label={p.playing ? "Pause" : p.ended ? "Play again" : "Play"} className="grid size-14 shrink-0 cursor-pointer place-items-center rounded-full bg-leaf text-white">
          <svg viewBox="0 0 24 24" className="size-7" fill="currentColor" aria-hidden><path d={p.playing ? "M7 5H10.5V19H7ZM13.5 5H17V19H13.5Z" : "M8 5L19 12L8 19Z"} /></svg>
        </button>
        <div className="min-w-0 grow">
          <input type="range" min={0} max={p.totalMs} step={1000} value={p.positionMs} onChange={e => p.seek(Number(e.target.value))}
            aria-label="Position in the story" aria-valuetext={`${clock(p.positionMs)} of ${clock(p.totalMs)}`} className="h-8 w-full cursor-pointer accent-leaf" />
          <div className="flex justify-between text-sm tabular-nums text-muted"><span>{clock(p.positionMs)}</span><span>{clock(p.totalMs)}</span></div>
        </div>
      </div>

      {atEnd && (
        <Arrive>
          {part === "story" ? <EndScreen manifest={manifest} book={book} /> : (
            <div className="mt-8 space-y-12">
              <Link to={base} className="inline-flex min-h-12 items-center rounded bg-leaf px-6 text-white">Play the full story</Link>
              {book && <BookLinks book={book} language={manifest.language} />}
            </div>
          )}
        </Arrive>
      )}

      {scenes.length > 1 && (
        <nav aria-label="Scenes" className="mt-6">
          <h2 className="font-serif text-lg font-semibold">Scenes</h2>
          <ol className="mt-2 divide-y divide-rule">
            {scenes.map((x, i) => (
              <li key={x.audio}>
                <button onClick={() => p.seek(p.starts[i]!)} aria-current={i === p.index || undefined}
                  className={`flex min-h-12 w-full cursor-pointer items-center gap-3 text-left ${i === p.index ? "font-semibold text-leaf" : ""}`}>
                  <span className="w-5 tabular-nums">{i + 1}</span><span lang={htmlLang(manifest.language)} className="grow font-serif text-lg">{x.title}</span>
                  <span className="text-sm font-normal tabular-nums text-muted">{clock(p.starts[i]!)}</span>
                </button>
              </li>
            ))}
          </ol>
          {!atEnd && <button onClick={() => setAtEnd(true)} className="mt-4 min-h-11 cursor-pointer text-left text-leaf underline underline-offset-2">Skip to {manifest.cards.length > 0 ? "the flashcards, feedback" : "feedback"} and book links</button>}
        </nav>
      )}
    </main>
  );
}

/** Keeps the previous picture underneath while the new one fades in. */
export function Stage({ scenes, index, playing }: { scenes: Pick<ManifestScene, "image" | "durationMs">[]; index: number; playing: boolean }) {
  const [shown, setShown] = useState<number[]>([index]);
  useEffect(() => { setShown(old => (old.at(-1) === index ? old : [old.at(-1)!, index])); }, [index]);
  const next = scenes[index + 1]?.image;
  return (
    <div className={`relative mt-4 aspect-video overflow-hidden rounded bg-rule ${playing ? "" : "is-paused"}`}>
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
