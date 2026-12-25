import type { Turn } from "./pages.ts";

const FOLD = 320, SETTLE = 80, FADE = 150, LAMP = 350; // a turn is well under half a second
const pseudo = (name: string, frames: Keyframe[], options: KeyframeAnimationOptions) =>
  document.documentElement.animate(frames, { fill: "both", ...options, pseudoElement: `::view-transition-${name}` });

/** Shows the next screen under a turning page. change must put the new screen in place before it returns.
 * The new screen is live from the first moment: a tap or a key works on it and ends the turn. */
export function turnPage(turn: Turn | null, change: () => void) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!turn || !document.startViewTransition || document.hidden) return change();
  const old = document.querySelector(".book")?.getBoundingClientRect(), inBook = old !== undefined;
  const sheet = document.createElement("div");
  sheet.className = inBook ? "turning" : "turning turning-cover";
  sheet.ariaHidden = "true";
  let run = () => {};
  const view = document.startViewTransition(() => {
    change();
    delete document.documentElement.dataset.returning;
    const box = document.querySelector(".book")?.getBoundingClientRect();
    if (still || !box) return;
    // From a spread, half the book turns over the gutter. On a phone the whole page leaves to the left, and comes back from there.
    const spread = inBook && matchMedia("(min-width: 64rem)").matches, back = turn === "back";
    document.documentElement.dataset.returning = String(back && !spread); // then the new page lies on top of the old one
    const width = spread ? box.width / 2 : box.width, left = spread && back ? box.left + width : box.left, top = Math.max(0, box.top);
    Object.assign(sheet.style, { left: `${left}px`, width: `${width}px`, top: `${top}px`, height: `${Math.min(innerHeight, Math.max(box.bottom, old?.bottom ?? 0)) - top}px` });
    document.body.append(sheet);
    const at = (x: number, scale: number) => `translateX(${x}px) scaleX(${scale})`;
    const cut = (side: "left" | "right", px: number) => (side === "right" ? `inset(0 ${px}px 0 0)` : `inset(0 0 0 ${px}px)`);
    const right = innerWidth - box.right;
    run = () => {
      const time = { duration: FOLD, easing: "ease-in-out" };
      if (spread) {
        const side = back ? "left" : "right", edge = back ? box.left : right;
        pseudo("old(root)", [{ clipPath: cut(side, edge) }, { clipPath: cut(side, edge + width) }], time);
        pseudo("old(root)", [{ opacity: 0 }, { opacity: 0 }], { duration: SETTLE, delay: FOLD, fill: "forwards" }); // gone once the sheet lies flat
        pseudo("new(turning)", [{ transform: at(back ? -width : 2 * width, 0) }, { transform: "none" }], time);
        pseudo("group(turning)", [{ opacity: 1 }, { opacity: 0 }], { duration: SETTLE, delay: FOLD });
      } else {
        const away = { transform: at(-width, 1) }, start = { transform: at(width, 0) };
        const whole = { clipPath: cut("right", right) }, gone = { clipPath: cut("right", right + width) };
        pseudo(back ? "new(root)" : "old(root)", back ? [gone, whole] : [whole, gone], time);
        pseudo("new(turning)", back ? [away, start] : [start, away], time);
      }
    };
  });
  play(view, () => {
    if (still) pseudo("old(root)", [{ opacity: 1 }, { opacity: 0 }], { duration: FADE });
    else run();
  }, () => sheet.remove());
}

/** The reading lamp: switched on, its light spreads over the page; switched off, it draws back into the lamp. */
export function lampLight(lamp: Element, on: boolean, change: () => void) {
  if (!document.startViewTransition || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
  const box = lamp.getBoundingClientRect(), x = box.left + box.width / 2, y = box.top + box.height / 2;
  const circle = (r: number) => ({ clipPath: `circle(${r}px at ${x}px ${y}px)` });
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const view = document.startViewTransition(() => {
    change();
    document.documentElement.dataset.returning = String(on); // the lit page is always the one on top
  });
  play(view, () => { pseudo(on ? "new(root)" : "old(root)", on ? [circle(0), circle(far)] : [circle(far), circle(0)], { duration: LAMP, easing: on ? "ease-out" : "ease-in" }); });
}

/** Runs the movement. A tap or a key ends it. */
function play(view: ViewTransition, run: () => void, after = () => {}) {
  const skip = new AbortController();
  const stop = (e: Event) => {
    if (e.type === "pointerdown") passOn();
    view.skipTransition();
  };
  for (const event of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(event, stop, { signal: skip.signal, passive: true, capture: true });
  view.ready.then(run).catch(() => {}); // skipped, or a newer one took over: the new screen is simply there
  void view.finished.catch(() => {}).finally(() => { after(); skip.abort(); });
}

/** A press that begins during the turn is reported on the whole document. This hands its click to what lies there. */
function passOn() {
  const click = (e: MouseEvent) => {
    if (e.target !== document.documentElement) return;
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("a, button, label, input, select, textarea");
    hit?.focus();
    hit?.click();
  };
  addEventListener("click", click, { once: true, capture: true });
  setTimeout(() => removeEventListener("click", click, true), 1_000);
}
