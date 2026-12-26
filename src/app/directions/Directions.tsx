import { type CSSProperties, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Book, BookDetails, Library } from "../../shared/api.ts";
import { languageName, originalStoryLanguage } from "../../shared/languages.ts";
import { Entry, Lamp, PartHeading } from "../book.tsx";
import { LanguageChoice, minutes } from "../LanguagePicker.tsx";
import { PORTRAITS } from "../portraits.ts";
import { useTheme } from "../theme.ts";
import { LoadError, replaceQuery, useApi, useTitle } from "../ui.tsx";
import { Cloth, dyeOf, plateSeed } from "./cloth.tsx";
import { WhiteLine } from "../art/engrave.tsx";
import { GenrePlate, WindowPlate } from "../art/plates.tsx";
import "./directions.css";

type Direction = "a" | "b";
type State = "closed" | "opening" | "open";
const NAMES = { a: "A. Printed cloth", b: "B. Engraver's plates" };
const OPEN = 1200, MOVE = 520, TOUCH = 160; // the same numbers as --t-open, --t-move and --t-touch
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const lift = "cubic-bezier(0.22, 0.7, 0.2, 1)";
type From = { cover: DOMRect; title: DOMRect | null } | null;

/** Development only, and linked from nowhere: two art directions for the opening and one book page, on the app's real data. */
export default function Directions() {
  const start = new URLSearchParams(location.search);
  const [dir, setDir] = useState<Direction>(start.get("d") === "b" ? "b" : "a");
  const [book, setBook] = useState(start.get("book") ?? "");
  const [state, setState] = useState<State>(start.get("open") || start.get("book") ? "open" : "closed");
  const from = useRef<From>(null);
  const [library, retry] = useApi<Library>("/api/books");
  useTitle("Art directions");
  const known = library.kind === "ready" ? library.data.books.find(b => b.id === book) : undefined; // so the cover and title are there at once
  useEffect(() => replaceQuery({ d: dir, book, open: state === "closed" ? "" : "1" }), [dir, book, state]);

  /** Cover and title are measured where they are now, and set off from there on the next page. */
  const travel = (id: string, el: Element | null) => {
    const cover = el?.querySelector("[data-cover]") ?? document.querySelector("[data-volume]"), title = el?.querySelector("[data-title]") ?? document.querySelector("h1[data-title]");
    from.current = cover ? { cover: cover.getBoundingClientRect(), title: title?.getBoundingClientRect() ?? null } : null;
    const change = () => { flushSync(() => setBook(id)); scrollTo({ top: 0, behavior: "instant" }); };
    if (still() || !document.startViewTransition) return change();
    // The old page fades off the new one, which is already live and moving underneath.
    document.startViewTransition(change).ready.then(() => document.documentElement.animate([{ opacity: 1 }, { opacity: 0 }], { duration: TOUCH, fill: "both", pseudoElement: "::view-transition-old(root)" })).catch(() => {});
  };
  const again = (d: Direction, s: State, b = "") => { from.current = null; setDir(d); setState(s); setBook(b); scrollTo(0, 0); };
  return (
    <main className="k" data-dir={dir} data-state={state}>
      <WhiteLine value={useTheme()[0] === "night"}>
        <Bound key={dir} dir={dir} state={state} setState={setState}
          left={book ? known && <Facing key={book} dir={dir} book={known} from={from} back={() => travel("", null)} /> : <Title dir={dir} />}
          right={book ? known ? <Details key={book} book={known}  from={from} back={() => travel("", null)} /> : null
            : library.kind === "ready" ? <Contents data={library.data} dir={dir} from={from} onPick={travel} /> : library.kind === "loading" ? null : <LoadError what="the books" retry={retry} />} />
      </WhiteLine>
      <nav aria-label="Prototype" className="k-tools">
        {(["a", "b"] as const).map(d => <button key={d} aria-pressed={d === dir} onClick={() => again(d, state, book)}>{NAMES[d]}</button>)}
        <button onClick={() => again(dir, "closed")}>Closed book</button>
        <button onClick={() => again(dir, "open", "godaan")}>Book page</button>
      </nav>
    </main>
  );
}

/** The whole book: boards, spine, page edges, and two facing pages that are the real, live screen. Once open it lies flat and nothing is transformed. */
function Bound({ dir, state, setState, left, right }: { dir: Direction; state: State; setState: (s: State) => void; left: ReactNode; right: ReactNode }) {
  const tilt = useRef<HTMLDivElement>(null), closed = state === "closed";
  useEffect(() => { // the closed book leans a little toward the pointer
    if (!closed || still() || !matchMedia("(hover: hover)").matches) return;
    let frame = 0, x = 0, y = 0, tx = 0, ty = 0;
    const step = () => {
      x += (tx - x) * 0.12; y += (ty - y) * 0.12;
      if (tilt.current) tilt.current.style.transform = `rotateX(${(-y * 4).toFixed(2)}deg) rotateY(${(x * 5).toFixed(2)}deg)`;
      frame = Math.abs(tx - x) + Math.abs(ty - y) > 0.002 ? requestAnimationFrame(step) : 0;
    };
    const move = (e: PointerEvent) => { tx = (e.clientX / innerWidth) * 2 - 1; ty = (e.clientY / innerHeight) * 2 - 1; frame ||= requestAnimationFrame(step); };
    addEventListener("pointermove", move, { passive: true });
    return () => { removeEventListener("pointermove", move); cancelAnimationFrame(frame); if (tilt.current) tilt.current.style.transform = ""; };
  }, [closed]);
  useEffect(() => { // any tap or key ends the opening at once
    if (state !== "opening") return;
    const done = () => setState("open"), t = setTimeout(done, still() ? 160 : OPEN + 60);
    for (const e of ["pointerdown", "keydown", "wheel"]) addEventListener(e, done, { passive: true });
    return () => { clearTimeout(t); for (const e of ["pointerdown", "keydown", "wheel"]) removeEventListener(e, done); };
  }, [state]);
  const open = () => setState("opening");
  return (
    <div className="k-desk">
      <div className="k-stage"><div ref={tilt} className="k-tilt">
        <div className="k-lies"><div className="k-shadow" aria-hidden /></div>
        <div className="k-book">
          {state !== "open" && <div aria-hidden className="k-solid">
            <i className="k-back" /><i className="k-back-foot" /><i className="k-foot" /><i className="k-fore" /><i className="k-spine" />
          </div>}
          <div className="k-page k-left" inert={closed}>{left}</div>
          <div className="k-page k-right" inert={closed}>{right}{state !== "open" && <i aria-hidden className="k-shade" />}</div>
          {state !== "open" && <div aria-hidden className="k-leaf"><i className="k-shade" /></div>}
          <div aria-hidden className="k-board" onClick={closed ? open : undefined}>
            <div className="k-outer"><Cover dir={dir} /></div><i className="k-inner" /><i className="k-board-foot" /><i className="k-board-fore" />
          </div>
        </div>
      </div></div>
      {closed && <div className="k-invite"><p>Great novels, told in your language.</p><button type="button" onClick={open} className="btn k-btn">Open the book</button></div>}
    </div>
  );
}

const HOUSE = { id: "kitabe", genre: null, originalLanguage: "hi-IN" };
/** The front board. The name is on it as gold stamping; the page behind it has the real heading. */
function Cover({ dir }: { dir: Direction }) {
  if (dir === "a") return <><Cloth book={HOUSE} border={false} /><div className="k-stamp"><span>KITABE</span></div></>;
  return <div className="k-quarter"><span className="k-gilt">KITABE</span><WhiteLine value={false}><svg viewBox="0 0 400 480" className="k-print"><WindowPlate /></svg></WhiteLine></div>;
}

// A printed cover is an object: by night it is only dimmed, never cut the other way.
/** Facing the contents: the frontispiece. */
function Title({ dir }: { dir: Direction }) {
  return (
    <div className="k-front">
      <div className="k-frame">{dir === "a" && <div className="k-hem"><Cloth book={HOUSE} border={false} /></div>}<svg viewBox="0 0 400 480" role="img" aria-label="An open window above a river, with a lantern and an open book on the sill"><WindowPlate /></svg></div>
      <h1 className="text-3xl font-semibold">KITABE</h1>
      <p className="text-muted">Great novels, told in your language.</p>
    </div>
  );
}

/** A book's cover, flat. The volume wears the same one. */
const Art = ({ dir, book }: { dir: Direction; book: Book }) => dir === "a" ? <Cloth book={book} />
  : <div className="k-quarter" style={{ "--ground": dyeOf(book).ground === "#efe4cb" ? dyeOf(book).main : dyeOf(book).ground } as CSSProperties}><WhiteLine value={false}><svg viewBox="0 0 200 240" preserveAspectRatio="xMidYMid slice" className="k-print" aria-hidden><GenrePlate genre={book.genre?.id ?? ""} seed={plateSeed(book.id)} /></svg></WhiteLine></div>;

function Contents({ data: { books, genres }, dir, from, onPick }: { data: Library; dir: Direction; from: { current: From }; onPick: (id: string, el: Element) => void }) {
  const parts = genres.map((g, i) => ({ ...g, number: i + 1, books: books.filter(b => b.genre?.id === g.id) })).filter(p => p.books.length), order = parts.flatMap(p => p.books);
  const list = useRef<HTMLDivElement>(null), last = useRef(sessionStorage.getItem("k-last"));
  useLayoutEffect(() => { // coming back: the volume is put down where it was taken from
    const cover = list.current?.querySelector(`[data-id="${last.current}"] [data-cover]`), start = from.current;
    from.current = null;
    if (cover && start && !still()) fly(cover, start.cover);
  }, []);
  return (
    <>
      <div className="running-head justify-end"><Lamp /></div>
      <div className="k-headpiece">
        <div>{dir === "a" && <div className="k-hem"><Cloth book={HOUSE} border={false} /></div>}<svg viewBox="20 92 360 180" aria-hidden><WindowPlate sill={false} /></svg></div>
        <h1 className="text-3xl font-semibold">KITABE</h1>
      </div>
      <h2 className="text-2xl font-semibold">Contents</h2>
      <div ref={list} className="mt-8 space-y-8">
        {parts.map(p => (
          <section key={p.id} aria-label={p.name}>
            <PartHeading number={p.number}>{p.name}</PartHeading>
            <ol className="mt-2">{p.books.map(b => {
              const story = b.stories.find(s => s.language === originalStoryLanguage(b.originalLanguage)) ?? b.stories[0];
              return (
                <li key={b.id}><button type="button" data-id={b.id} className="k-entry" onClick={e => { sessionStorage.setItem("k-last", b.id); onPick(b.id, e.currentTarget); }}>
                  <span aria-hidden data-cover className="k-thumb"><Art dir={dir} book={b} /></span>
                  <Entry number={order.indexOf(b) + 1} title={<span data-title>{b.title}</span>} end={story ? minutes(story.durationMs) : "Not told yet"} quiet={!story}>
                    {b.author.name}<br />{b.titleNative && b.titleNative !== b.title && <><span lang={b.originalLanguage} className="text-base">{b.titleNative}</span> · </>}{languageName(b.originalLanguage)}, {b.publishedYear}
                  </Entry>
                </button></li>
              );
            })}</ol>
          </section>
        ))}
      </div>
    </>
  );
}

/** Moves something from where its twin was to where it is now. Only transforms, so nothing around it is laid out again. */
function fly(el: Element, from: DOMRect, rise = 1.06) {
  for (const a of el.getAnimations()) a.cancel(); // measure where it will rest, not where it is on its way
  const to = el.getBoundingClientRect(), k = from.height / to.height;
  const dx = from.left + from.width / 2 - to.left - to.width / 2, dy = from.top + from.height / 2 - to.top - to.height / 2;
  el.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${k})` }, { transform: `translate(${dx * 0.3}px, ${dy * 0.3 - 16}px) scale(${(k + 2) / 3 * rise})`, offset: 0.55 }, { transform: "none" }], { duration: MOVE, easing: lift });
}

function Facing({ dir, book, from, back }: { dir: Direction; book: Book; from: { current: From }; back: () => void }) {
  const volume = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const start = from.current;
    if (!volume.current || !start || still()) return;
    fly(volume.current, start.cover);
    volume.current.querySelector(".v")?.animate([{ transform: "rotateX(0deg) rotateY(0deg)" }, {}], { duration: MOVE + 180, easing: lift });
  }, [book]);
  const { author } = book, portrait = PORTRAITS[author.id];
  return (
    <>
    <div className="running-head k-first"><button type="button" onClick={back} className="link">Contents</button><Lamp /></div>
    <div className="k-facing">
      <div ref={volume} data-volume className="v-stage"><Volume dir={dir} book={book} /></div>
      <figure className="k-author k-ink">
        <div className="k-portrait">{portrait ? <img src={portrait.file} alt={`Portrait of ${author.name}`} width="433" height="505" /> : <span lang={book.originalLanguage}>{author.nameNative ?? author.name}</span>}</div>
        <figcaption><span className="block font-semibold">{author.name}</span><span className="block text-base text-muted">{author.birthYear}–{author.deathYear}</span>
          {portrait && <a href={portrait.source} target="_blank" rel="noreferrer" className="link text-sm">Portrait: public domain</a>}</figcaption>
      </figure>
    </div>
    </>
  );
}

/** A real volume made of twelve flat pieces: two boards with their edges, a spine, and the cut edges of the pages. */
function Volume({ dir, book }: { dir: Direction; book: Book }) {
  const dye = dyeOf(book), quarter = dir === "b", lang = book.originalLanguage, name = book.titleNative ?? book.title;
  return (
    <div className="v" aria-hidden style={{ "--ground": quarter && dye.ground === "#efe4cb" ? dye.main : dye.ground, "--main": dye.main } as CSSProperties}>
      <i className="v-lies" /><i className="v-back" /><i className="v-fore" /><i className="v-foot" /><i className="v-head" />
      <i className="v-edge v-edge-fore" /><i className="v-edge v-edge-fore v-far" /><i className="v-edge v-edge-foot" /><i className="v-edge v-edge-foot v-far" />
      <div className="v-spine">{!quarter && <Cloth book={book} border={false} />}<span lang={lang}>{name}</span></div>
      <div className="v-front"><Art dir={dir} book={book} /><div className="v-label"><b lang={lang}>{name}</b><span>{book.author.name}</span></div></div>
    </div>
  );
}

function Details({ book, from, back }: { book: Book; from: { current: From }; back: () => void }) {
  const [state, retry] = useApi<BookDetails>(`/api/books/${encodeURIComponent(book.id)}`), title = useRef<HTMLHeadingElement>(null);
  const details = state.kind === "ready" ? state.data : null;
  useLayoutEffect(() => {
    const el = title.current, start = from.current?.title;
    if (!el || !start || still()) return;
    for (const a of el.getAnimations()) a.cancel();
    const to = el.getBoundingClientRect(), k = start.height / to.height;
    el.animate([{ transform: `translate(${start.left - to.left}px, ${start.top - to.top}px) scale(${k})` }, { transform: "none" }], { duration: MOVE * 0.75, easing: lift });
  }, []);
  return (
    <>
      <div className="running-head k-second"><button type="button" onClick={back} className="link">Contents</button><Lamp /></div>
      {state.kind === "error" && <LoadError what="this book" retry={retry} />}
      <h1 ref={title} data-title className="origin-top-left self-start text-3xl font-semibold wrap-anywhere">{book.title}</h1>
      {details && <div className="k-ink">
          <p className="mt-2 text-muted">{book.titleNative && <><span lang={book.originalLanguage} className="text-xl">{book.titleNative}</span> · </>}{book.author.name}</p>
          <p className="mt-6 max-w-prose text-pretty">{book.description}</p>
          <div className="flex flex-col"><LanguageChoice details={details} /></div>
          <section aria-labelledby="edition" className="mt-8 border-t border-gold pt-6">
            <h2 id="edition" className="text-lg font-semibold">About the original</h2>
            <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 font-sans text-base">
              {[["First published", book.publishedYear], ["Written in", languageName(book.originalLanguage)], ["Genre", book.genre?.name], ["Rights", `Public domain in India since ${book.source.freeSince}`]].map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="text-pretty">{v}</dd></div>)}
            </dl>
          </section>
        </div>}
    </>
  );
}
