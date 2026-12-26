import { useEffect, useRef, type PointerEvent } from "react";
import { flushSync } from "react-dom";
import { useTheme } from "./theme.ts";

const KEY = "ek-panna-opened";
const remember = () => { try { localStorage.setItem(KEY, "1"); } catch { /* The book remains usable without storage. */ } };

/** Deep links and repeat visits go directly to their page. */
export function coverIsClosed() {
  if (location.pathname === "/" && !location.search) { try { return localStorage.getItem(KEY) !== "1"; } catch { return true; } }
  remember();
  return false;
}

/** Original leaf-and-stitch block print. No religious or borrowed emblems. */
function ClothPrint() {
  return <svg className="binding-print" viewBox="0 0 280 160" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
    {Array.from({ length: 24 }, (_, i) => {
      const x = 20 + i % 6 * 48, y = 18 + Math.floor(i / 6) * 40;
      return <g key={i} transform={`translate(${x} ${y})`}>
        <path d="M0-13Q17 0 0 13Q-17 0 0-13Z" fill="currentColor" opacity={i % 3 === 0 ? .5 : .16} />
        <path d="M0-10V10M0-3L4-7M0 5L-4 1" />
      </g>;
    })}
  </svg>;
}

/** An inert, disposable paper animation; the real Contents is available immediately underneath.
 * The next interaction dismisses it before the event reaches its intended control. */
function openCover(element: HTMLElement | null, change: () => void) {
  remember();
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!element || still || document.hidden || !CSS.supports("transform-style", "preserve-3d") || !element.animate) {
    flushSync(change);
    return;
  }
  const box = element.getBoundingClientRect();
  const shell = document.createElement("div");
  shell.className = "opening-echo";
  shell.ariaHidden = "true";
  shell.inert = true;
  const copy = element.cloneNode(true) as HTMLElement;
  copy.classList.add("binding-opening");
  copy.style.cssText = `position:absolute;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;--tilt-x:0deg;--tilt-y:0deg;`;
  shell.append(copy);
  document.body.append(shell);
  flushSync(change);
  const style = getComputedStyle(document.documentElement);
  const time = style.getPropertyValue("--motion-opening").trim();
  const duration = (parseFloat(time) * (time.endsWith("ms") ? 1 : 1000)) || 1200;
  const ease = style.getPropertyValue("--ease-paper").trim();
  const animations = [
    copy.querySelector(".binding-lid")!.animate([{ transform: "rotateY(0deg)" }, { transform: "rotateY(-164deg)" }], { duration, easing: ease, fill: "forwards" }),
    shell.animate([{ opacity: 1, offset: 0 }, { opacity: 1, offset: .55 }, { opacity: 0, offset: 1 }], { duration, easing: ease, fill: "forwards" }),
  ];
  const events = new AbortController();
  const finish = () => { events.abort(); animations.forEach(a => a.cancel()); shell.remove(); };
  for (const event of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(event, finish, { capture: true, passive: true, signal: events.signal });
  addEventListener("visibilitychange", finish, { once: true, signal: events.signal });
  void Promise.all(animations.map(a => a.finished)).then(finish, finish);
}

export function FrontCover({ onOpen }: { onOpen: () => void }) {
  const volume = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const [theme, flip] = useTheme();
  const reset = () => {
    cancelAnimationFrame(frame.current);
    volume.current?.style.removeProperty("--tilt-x");
    volume.current?.style.removeProperty("--tilt-y");
  };
  useEffect(() => {
    const resetOnHidden = () => { if (document.hidden) reset(); };
    document.addEventListener("visibilitychange", resetOnHidden);
    return () => { cancelAnimationFrame(frame.current); document.removeEventListener("visibilitychange", resetOnHidden); };
  }, []);
  const tilt = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width - .5, y = (e.clientY - box.top) / box.height - .5;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      volume.current?.style.setProperty("--tilt-x", `${-y * 3}deg`);
      volume.current?.style.setProperty("--tilt-y", `${x * 4}deg`);
    });
  };
  return <main className="opening-desk">
    <header className="opening-header">
      <span className="opening-imprint">THE KITABE LIBRARY</span>
      <button type="button" role="switch" aria-checked={theme === "day"} aria-label="Reading lamp" title={theme === "day" ? "Turn the lamp off" : "Turn the lamp on"} onClick={flip} className="opening-lamp">
        <svg viewBox="0 0 64 80" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M20 9H44L55 34H9ZM32 34V69M19 72H45M24 13L17 29M29 13L26 29M43 34V46" /><path d="M12 36H52L61 76H3Z" className="lamp-pool" /></svg>
      </button>
    </header>
    <div className="opening-stage">
      <div ref={volume} className="binding-volume" onPointerMove={tilt} onPointerLeave={reset}>
        <div className="binding-pages" aria-hidden="true" />
        <div className="binding-inside" aria-hidden="true"><span>KITABE</span><span>A world between covers.</span></div>
        <div className="binding-lid">
          <div className="binding-face">
            <p className="binding-small">A LIBRARY OF VOICES</p>
            <div><h1>KITABE</h1><p className="binding-subtitle">Great novels, told<br />in your language.</p></div>
            <ClothPrint />
            <p className="binding-small">OPEN A BOOK. FIND A WORLD.</p>
          </div>
          <div className="binding-verso" aria-hidden="true" />
        </div>
      </div>
    </div>
    <div className="opening-actions">
      <button type="button" className="btn opening-primary" onClick={() => openCover(volume.current, onOpen)}>Open the book <span aria-hidden="true">→</span></button>
      <button type="button" className="link" onClick={() => { remember(); onOpen(); }}>Skip opening</button>
    </div>
    <p className="opening-colophon">Stories across languages.<br className="sm:hidden" /> A little closer to the book.</p>
  </main>;
}
