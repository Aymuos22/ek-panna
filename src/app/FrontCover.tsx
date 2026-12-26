import { type RefObject, useEffect } from "react";
import { WindowPlate } from "./art/plates.tsx";

/** The closed book on the desk, the book while its cover swings open, and the rest of the visit. */
export type Cover = "closed" | "opening" | "open";
const KEY = "ek-panna-opened";
const remember = () => { try { localStorage.setItem(KEY, "1"); } catch { /* private browsing: the cover shows again next time */ } };

/** Asked once, when the app starts. Only a first visit to the plain home page has a cover. Whoever comes by a link to a book or a search is in already. */
export function coverIsClosed() {
  if (location.pathname === "/" && !location.search) { try { return localStorage.getItem(KEY) !== "1"; } catch { return true; } }
  remember();
  return false;
}

/** The parts of the binding, for Book. How they stand and move is in index.css, under "The opening". */
export const BOARDS = (
  <div aria-hidden className="solid">
    <i className="lies" /><i className="under" /><i className="rim under-foot" /><i className="cut foot" /><i className="cut fore" /><i className="spine" />
    <i className="cast" /><div className="leaf"><i className="cast" /></div>
    <div className="board">
      <div className="outer"><div className="binding"><span className="gilt">KITABE</span><svg viewBox="0 0 400 480" className="print"><WindowPlate /></svg></div></div>
      <i className="inner" /><i className="rim rim-foot" /><i className="rim rim-fore" />
    </div>
  </div>
);

/** Its words lie flat on the desk, where they can be read. A tap anywhere on the desk or the book opens it too. */
export function Invitation() {
  return (
    <main className="invite">
      <h1 className="sr-only">KITABE</h1>
      <p>Great novels, told in your language.</p>
      <button type="button" className="btn">Open the book</button>
    </main>
  );
}

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The closed book leans a little toward the pointer. Opened, it moves until its transitions have run, or until the reader does something. */
export function useOpening(frame: RefObject<HTMLElement | null>, cover: Cover, setCover: (cover: Cover) => void) {
  useEffect(() => {
    const book = frame.current?.querySelector<HTMLElement>(".book");
    if (cover !== "closed" || !book || still() || !matchMedia("(hover: hover)").matches) return;
    let waiting = 0, x = 0, y = 0, toX = 0, toY = 0;
    const step = () => {
      x += (toX - x) * 0.12;
      y += (toY - y) * 0.12;
      book.style.rotate = `${-y} ${x} 0 ${(Math.hypot(x, y) * 5).toFixed(3)}deg`;
      waiting = Math.abs(toX - x) + Math.abs(toY - y) > 0.002 ? requestAnimationFrame(step) : 0;
    };
    const lean = (e: PointerEvent) => {
      toX = (e.clientX / innerWidth) * 2 - 1;
      toY = (e.clientY / innerHeight) * 2 - 1;
      waiting ||= requestAnimationFrame(step);
    };
    addEventListener("pointermove", lean, { passive: true });
    return () => { removeEventListener("pointermove", lean); cancelAnimationFrame(waiting); };
  }, [cover]);

  useEffect(() => {
    if (cover !== "opening") return;
    remember();
    const book = frame.current?.querySelector<HTMLElement>(".book");
    if (book) book.style.rotate = "";
    let over = false;
    const begun = performance.now(), done = () => { if (!over) setCover("open"); };
    const stop = (e: Event) => { if (e.timeStamp > begun) done(); }; // not the tap that began it, which is still on its way up
    // A click, not a press: by then the browser knows what was meant, so the tap that ends the opening still does its job.
    const events = ["click", "keydown", "wheel", "touchmove"];
    for (const event of events) addEventListener(event, stop, { passive: true });
    const moving = frame.current?.getAnimations({ subtree: true }).filter(a => a instanceof CSSTransition) ?? [];
    void Promise.allSettled(moving.map(a => a.finished)).then(done);
    return () => { over = true; for (const event of events) removeEventListener(event, stop); };
  }, [cover]);
}
