import { printOf } from "./art/print.tsx";
import type { Turn } from "./pages.ts";

const TIME = 520, FADE = 160, LAMP = 350; // TIME and FADE are --t-move and --t-touch
export const LIGHTING = 1650, SNUFFING = 2000; // the length of .lighter, and of .lighter[data-out]
const STRIPS = 7, FRAMES = 18; // how many flat pieces make the bend, and how many poses the movement
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
type Box = { left: number; top: number; width: number; height: number };
let finish = () => {}; // the turn that is still going on
let covered = false;
/** While a new screen is being put in place: whether the old page lies over it at first. What takes long to lay out can then come a step later, unseen, and the tap is answered sooner. */
export const isCovered = () => covered;

/** Shows the next screen under a turning page. change must put the new screen in place before it returns.
 * travels: whether a cover, a title or a portrait may move across; not when only the next leaf of the same screen is shown.
 * The new screen is live from the first moment. The sheet is a picture of a page that lies on top and never catches a tap; any tap or key takes it away. */
export function turnPage(turn: Turn | null, change: () => void, travels = true) {
  finish();
  const old = document.querySelector<HTMLElement>(".book");
  if (!turn || !old || still() || document.hidden) { change(); return inkIn(); }
  // In a spread one leaf turns over the fold. On a phone the page is lifted off to the left, and comes back from there.
  const spread = matchMedia("(min-width: 64rem)").matches, back = turn === "back", pages = [...old.children].filter(x => x.matches(".page"));
  if (spread && pages.length < 2) { change(); return inkIn(); }
  // The player's controls run across both pages: then the whole spread is copied, and each half shows its side of it.
  const across = spread && [...old.children].some(x => !x.matches(".page, .turners")), side = (right: boolean) => (across ? half(picture(old), right) : picture(pages[right ? 1 : 0]!));
  const under = spread ? side(back) : back ? picture(old) : null; // stays until the sheet covers it
  let front = spread ? side(!back) : back ? null : picture(old);
  const before = travels ? places(true) : new Map<string, Place>();
  covered = front !== null;
  change();
  covered = false;
  front ??= picture(document.querySelector(".book") ?? old);
  const moved = travel(before);
  play(front, under, spread && back, spread, moved);
}

type Place = { box: DOMRect; type: number; copy?: HTMLElement };
const marked = () => document.querySelectorAll<HTMLElement>("[data-travels]");
/** Where the things are that may be on the next screen too: a cover, a title, a portrait. Only what can be seen. */
function places(leaving = false) {
  const seen = new Map<string, Place>();
  for (const x of marked()) {
    const box = x.getBoundingClientRect();
    if (box.width && box.bottom > 0 && box.top < innerHeight) {
      const name = x.dataset.travels!, copy = leaving && !name.startsWith("title") ? drawnOnce(x, x.cloneNode(true) as HTMLElement) : undefined;
      seen.set(name, { box, type: parseFloat(getComputedStyle(x).fontSize), copy });
    }
  }
  return seen;
}

type Moved = { names: string[]; settle: () => void };
/** Moves what is on both screens from its old place to its new one. The thing itself moves, so at the end nothing has to be swapped.
 * How it looked before lies on top of it and fades on the way: the photograph becomes the drawn portrait, the cover becomes the volume. */
function travel(before: Map<string, Place>): Moved {
  const now = places(), names: string[] = [], runs: Animation[] = [], things: HTMLElement[] = [], passing = div("passing");
  const body = (x: Element, flatFirst: boolean) => { const v = x.querySelector(".volume-body"), flat = { transform: "rotateX(0deg) rotateY(0deg)" }; if (v) runs.push(v.animate(flatFirst ? [flat, {}] : [{}, flat], { duration: TIME, easing: "ease-in-out", fill: flatFirst ? "none" : "both" })); };
  for (const x of marked()) {
    const name = x.dataset.travels!, from = before.get(name), to = now.get(name);
    if (!from || !to || names.includes(name)) continue;
    const words = name.startsWith("title"), k = words ? from.type / to.type : from.box.width / to.box.width, dx = from.box.left - to.box.left, dy = from.box.top - to.box.top;
    const at = (part: number, more = 0) => ({ transform: `translate(${dx * part}px, ${dy * part - more * 18}px) scale(${1 + (k - 1) * part + more * 0.05})` });
    names.push(name);
    things.push(x);
    x.classList.add("travelling");
    const way: KeyframeAnimationOptions = { duration: TIME, easing: "cubic-bezier(0.22, 0.7, 0.2, 1)", fill: "backwards" };
    runs.push(x.animate(words ? [at(1), at(0)] : [at(1), { ...at(0.3, 1), offset: 0.5 }, at(0)], way));
    body(x, true); // a volume is lying flat when it is picked up
    if (!from.copy) continue;
    const past = div("player copied", { left: `${to.box.left}px`, top: `${to.box.top}px` }), size = div("", { width: `${from.box.width}px`, transform: `scale(${1 / k})` });
    size.append(from.copy);
    past.append(size);
    passing.append(past);
    runs.push(past.animate([at(1), { ...at(0.3, 1), offset: 0.5 }, at(0)], way), size.animate([{ opacity: 1 }, { opacity: 0, offset: 0.45 }, { opacity: 0 }], { duration: TIME, easing: "linear", fill: "both" }));
    body(from.copy, false);
  }
  passing.ariaHidden = "true";
  passing.inert = true;
  if (passing.childElementCount) document.body.append(passing);
  return { names, settle: () => { passing.remove(); for (const x of runs) x.cancel(); for (const x of things) x.classList.remove("travelling"); } };
}

/** Without a turn the new screen comes up like ink. */
function inkIn() {
  for (const page of document.querySelectorAll(".page, .sheet")) for (const x of page.children) x.animate([{ opacity: 0 }, {}], { duration: FADE, easing: "ease-out" });
}

/** In a copy, a drawing becomes the one picture that is kept of it. */
function drawnOnce(from: Element, copy: HTMLElement) {
  const drawn = [...from.querySelectorAll("svg[data-print]")];
  copy.querySelectorAll("svg[data-print]").forEach((x, i) => {
    const print = printOf(drawn[i]!)?.cloneNode() as HTMLImageElement | undefined;
    if (print) { print.setAttribute("class", x.getAttribute("class") ?? ""); x.replaceWith(print); }
  });
  return copy;
}

type Picture = { copy: Node; within: string; box: Box; dx: number; dy: number; width: number; tall: number };
/** A copy of what can be seen of a page, as it looks now. */
function picture(page: Element): Picture {
  const r = page.getBoundingClientRect(), top = Math.max(0, r.top), copy = page.cloneNode(true) as HTMLElement;
  // What sticks to the window has moved on the page, and what was written or chosen isn't part of a copy.
  const stuck = "[class*='sticky'], .player-bar", now = [...page.querySelectorAll<HTMLElement>(stuck)], then = [...copy.querySelectorAll<HTMLElement>(stuck)];
  now.forEach((x, i) => {
    if (getComputedStyle(x).position !== "sticky") return;
    const seen = x.getBoundingClientRect().top;
    x.style.position = "relative";
    const set = x.getBoundingClientRect().top;
    x.style.position = "";
    Object.assign(then[i]!.style, { position: "relative", inset: `${seen - set}px auto auto 0` });
  });
  const chosen = page.querySelectorAll("select"), choices = copy.querySelectorAll("select");
  chosen.forEach((x, i) => choices[i]!.options[x.selectedIndex]?.setAttribute("selected", ""));
  for (const x of copy.querySelectorAll("[name]")) x.removeAttribute("name"); // a second set of radio buttons would unset the first
  // Copies are laid out several times over, so a drawing becomes the one picture kept of it, and what lies below the window is left empty.
  drawnOnce(page, copy);
  const parts = "section, li, dl, fieldset", there = [...page.querySelectorAll(parts)], here = [...copy.querySelectorAll<HTMLElement>(parts)];
  const below = there.map(x => x.getBoundingClientRect());
  below.forEach((r, i) => { if (r.top > innerHeight) { here[i]!.replaceChildren(); Object.assign(here[i]!.style, { height: `${r.height}px`, padding: "0" }); } });
  // Of the flashcards only the side that is up can be seen; the row keeps the height the others gave it.
  const deck = page.querySelector(".deck"), pile = copy.querySelector<HTMLElement>(".deck");
  if (deck && pile) { pile.style.gridTemplateRows = getComputedStyle(deck).gridTemplateRows; for (const x of pile.querySelectorAll(".card[inert] .card-face, .card-face[aria-hidden='true']")) x.replaceChildren(); }
  // The same goes for the leaves that follow the one that is seen.
  const flow = page.querySelector<HTMLElement>(".flow"), end = r.right;
  if (flow && flow.scrollWidth > flow.clientWidth + 60) below.forEach((x, i) => { if (x.width && x.left >= end) here[i]!.remove(); });
  for (const x of copy.querySelectorAll("img")) x.decoding = "sync";
  const whole = document.createDocumentFragment();
  if (page.previousElementSibling?.matches(".page")) whole.append(Object.assign(document.createElement("div"), { className: "page", hidden: true })); // a right-hand page is styled as the second one
  whole.append(copy);
  copy.style.height = `${r.height}px`;
  return { copy: whole, within: page.closest(".player") ? "copied player" : "copied", box: { left: r.left, top, width: r.width, height: Math.min(innerHeight, r.bottom) - top }, dx: 0, dy: r.top - top, width: r.width, tall: r.height };
}

/** One side of a picture of the whole spread. */
function half(p: Picture, right: boolean): Picture { const width = p.box.width / 2, dx = right ? width : 0; return { ...p, dx, box: { ...p.box, left: p.box.left + dx, width } }; }

const div = (className: string, style: Partial<CSSStyleDeclaration> = {}) => { const x = document.createElement("div"); x.className = className; Object.assign(x.style, style); return x; };
/** A window onto a picture. from: how far its left edge is from the picture's. */
function pane({ copy, within, dx, dy, width }: Picture, from: number, className: string) {
  const x = div(className), inside = div(within, { width: `${width}px`, transform: `translate(${-from - dx}px, ${dy}px)` });
  inside.append(copy.cloneNode(true));
  x.append(inside);
  return x;
}

/** The outline of the open pages, for a piece of one: the same curve as the border-radius of .page in index.css, highest at 40% of the way from the fold.
 * It reaches a little past the sides, or the seams between the strips would show.
 * near and far: where the left and right edges of the piece lie, 0 at the fold and 1 at the outer edge. */
const HIGHEST = 0.4, FALLS = 0.4;
function arched({ dy, tall }: Picture, arch: number, near: number, far: number, steps: number) {
  const drop = (u: number) => { const fold = u < HIGHEST, x = fold ? 1 - u / HIGHEST : (u - HIGHEST) / (1 - HIGHEST); return arch * (fold ? 1 : FALLS) * (1 - Math.sqrt(Math.max(0, 1 - x * x))); };
  const along = Array.from({ length: steps + 1 }, (_, i) => ({ x: i === 0 ? "-2px" : i === steps ? "calc(100% + 2px)" : `${((100 * i) / steps).toFixed(2)}%`, y: drop(Math.min(1, Math.max(0, near + ((far - near) * i) / steps))) }));
  return `polygon(${[...along.map(({ x, y }) => `${x} ${(dy + y).toFixed(1)}px`), ...along.reverse().map(({ x, y }) => `${x} ${(dy + tall - y).toFixed(1)}px`)].join(", ")})`;
}

const DEGREE = Math.PI / 180, ease = (p: number) => p * p * (3 - 2 * p);
/** The bend of the paper at moment p: the angle at the fold, and how much each strip adds. In a spread the free edge is lifted first and lands last;
 * on a phone the page curls up from its free edge, so that its back can be seen before it is gone. */
const pose = (p: number, spread: boolean): [number, number] => {
  const e = ease(spread ? p : p * 0.8); // on a phone the rest of the way would be out of sight
  return spread ? [180 * e, (58 * Math.sin(2 * Math.PI * e)) / (STRIPS - 1)] : [108 * e ** 1.3, (150 * Math.sin(Math.PI * e ** 0.85)) / (STRIPS - 1)];
};

function play(front: Picture, under: Picture | null, toRight: boolean, spread: boolean, moved: Moved) {
  // What travels is not on the sheet any more, nor on the page below it.
  for (const p of [front, under]) for (const x of (p?.copy as DocumentFragment | undefined)?.querySelectorAll<HTMLElement>("[data-travels]") ?? []) if (moved.names.includes(x.dataset.travels!)) x.style.visibility = "hidden";
  const { box } = front, over = div("turning"), w = box.width / STRIPS, skip = new AbortController();
  const reverse = !spread && under !== null; // the page comes back the way it went
  const moments = Array.from({ length: FRAMES + 1 }, (_, i) => (reverse ? 1 - i / FRAMES : i / FRAMES));
  const run = (x: Element, frames: Keyframe[], easing = "linear") => x.animate(frames, { duration: TIME, easing, fill: "both" });
  over.ariaHidden = "true";
  over.inert = true;
  const place = (x: HTMLElement, b: Box) => { Object.assign(x.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` }); over.append(x); return x; };
  const arch = spread ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--arch")) || 0 : 0;
  if (under) {
    const still = place(pane(under, 0, "turning-under"), under.box);
    if (arch) still.style.clipPath = toRight ? arched(under, arch, 0, 1, 40) : arched(under, arch, 1, 0, 40);
  }
  // The shadow of the sheet on the page it uncovers, and then on the page it comes down on.
  const extent = (p: number) => { const [a, bend] = pose(p, spread); let x = 0; for (let i = 0; i < STRIPS; i++) x += Math.cos((a + bend * i) * DEGREE) / STRIPS; return x; };
  for (const landing of spread ? [false, true] : [false]) {
    const flip = landing !== toRight, shadow = place(div("turning-shadow"), landing ? { ...box, left: box.left + (toRight ? 1 : -1) * box.width } : box);
    shadow.style.transformOrigin = flip ? "right" : "left";
    run(shadow, moments.map(p => { const x = landing ? -extent(p) : extent(p); return { transform: `scaleX(${Math.max(0.02, Math.min(1.12, x + 0.14)).toFixed(3)})`, opacity: String((x > -0.1 ? 0.75 : 0) * Math.min(1, 6 * p * (landing ? 1 - p : 1))) }; }));
  }
  const sheet = place(div("turning-sheet"), box), sign = toRight ? 1 : -1;
  let hold: HTMLElement = sheet;
  for (let i = 0; i < STRIPS; i++) { // from the fold outward, each one hangs on the one before
    const strip = div("strip", { width: `${w + 0.6}px`, [toRight ? "right" : "left"]: i ? `${w}px` : "0", transformOrigin: toRight ? "right" : "left" });
    const from = toRight ? box.width - (i + 1) * w - 0.6 : i * w, face = pane(front, from, "strip-front"), reverseSide = div("strip-back");
    if (arch) {
      const inner = i / STRIPS, outer = (i + 1) / STRIPS;
      face.style.clipPath = toRight ? arched(front, arch, outer, inner, 8) : arched(front, arch, inner, outer, 8);
      reverseSide.style.clipPath = toRight ? arched(front, arch, inner, outer, 8) : arched(front, arch, outer, inner, 8); // seen from behind
    }
    strip.append(face, reverseSide);
    hold.append(strip);
    hold = strip;
    run(strip, moments.map(p => { const [a, bend] = pose(p, spread); return { transform: `rotateY(${(sign * (i ? bend : a)).toFixed(2)}deg)` }; }));
    // Each side is shaded from the fold to the free edge, so that the strips look like one curved sheet.
    const turned = (p: number, at: number) => { const [a, bend] = pose(p, spread); return Math.sin(Math.min(180, Math.max(0, a + bend * at)) * DEGREE); };
    for (const [side, depth] of [[face, 0.4], [reverseSide, 0.36]] as const) for (const [end, at] of [["near", i - 0.5], ["far", i + 0.5]] as const) {
      const shade = div(`strip-shade ${(end === "near") === (toRight !== (side === face)) ? "to-left" : "to-right"}`);
      side.append(shade);
      run(shade, moments.map(p => ({ opacity: (depth * turned(p, at)).toFixed(3) })));
    }
  }
  document.body.append(over);
  // The sheet lies flat a moment before the end, and the page that is there already comes through it.
  const last = over.animate([{ opacity: 1 }, { opacity: 1, offset: 0.86 }, { opacity: 0 }], { duration: TIME + 40, fill: "both" });
  const done = finish = () => { over.remove(); moved.settle(); skip.abort(); };
  last.finished.then(done, () => {});
  for (const event of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(event, done, { signal: skip.signal, passive: true, capture: true });
}

export const canMove = () => !still() && !document.hidden;
/** While someone is busy with the lamp: done after so many ms, skip at any tap or key outside the lamp itself, whose own press comes as a click. */
export function waitForLamp(lamp: Element, ms: number, done: () => void, skip: () => void) {
  const over = new AbortController(), timer = setTimeout(() => { over.abort(); done(); }, ms);
  const stop = (e: Event) => { if (!lamp.contains(e.target as Node) || (e instanceof KeyboardEvent && e.key !== "Enter" && e.key !== " ")) skip(); };
  for (const event of ["pointerdown", "keydown", "wheel"]) addEventListener(event, stop, { signal: over.signal, passive: true, capture: true });
  return () => { clearTimeout(timer); over.abort(); };
}

/** The reading lamp: lit, its light spreads over the page; put out, it draws back into the lamp. lamp: a function if it is only there after the change. */
const pseudo = (name: string, frames: Keyframe[], options: KeyframeAnimationOptions) =>
  document.documentElement.animate(frames, { fill: "both", ...options, pseudoElement: `::view-transition-${name}` });
export function lampLight(lamp: Element | (() => Element), on: boolean, change: () => void) {
  if (!document.startViewTransition || document.hidden || still()) return change();
  const middle = (of: Element) => { const box = of.getBoundingClientRect(); return [box.left + box.width / 2, box.top + box.height / 2] as const; };
  const before = lamp instanceof Element ? middle(lamp) : null;
  const view = document.startViewTransition(() => {
    change();
    document.documentElement.dataset.returning = String(on); // the lit page is always the one on top
  });
  lampPlay(view, () => {
    const [x, y] = before ?? middle((lamp as () => Element)()), far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const circle = (r: number) => ({ clipPath: `circle(${r}px at ${x}px ${y}px)` });
    pseudo(on ? "new(root)" : "old(root)", on ? [circle(0), circle(far)] : [circle(far), circle(0)], { duration: on ? LAMP * 2 : LAMP, easing: on ? "ease-out" : "ease-in" });
  });
}

/** Runs the change of light. A tap or a key ends it. */
function lampPlay(view: ViewTransition, run: () => void) {
  const skip = new AbortController();
  const stop = (e: Event) => {
    if (e.type === "pointerdown") passOn();
    view.skipTransition();
  };
  for (const event of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(event, stop, { signal: skip.signal, passive: true, capture: true });
  view.ready.then(run).catch(() => {}); // skipped, or a newer one took over: the new screen is simply there
  void view.finished.catch(() => {}).finally(() => skip.abort());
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
