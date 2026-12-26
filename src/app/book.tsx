import { type CSSProperties, type ReactNode, createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { useTheme } from "./theme.ts";
import { LampLighter } from "./art/lamplighter.tsx";
import { LIGHTING, SNUFFING, canMove, lampLight, turnPage, waitForLamp } from "./turn.ts";
import { Link } from "./ui.tsx";

/** Where an arrow at the edge of the book leads. */
export type Way = { to: string; label: string };
export const CONTENTS: Way = { to: "/", label: "Contents" };
type Leaves = { leaf: number; report: (page: string, leaves: number) => void; show: (leaf: number) => void };
const Leaves = createContext<Leaves>({ leaf: 0, report: () => {}, show: () => {} });
const keptLeaf = () => (history.state as { leaf?: number } | null)?.leaf ?? 0;

/** One page on a phone, two facing pages from 1024px. Give it two Pages.
 * A spread always has the same size: what doesn't fit on a page goes on overleaf. The arrows at its edges turn the leaves, and after the last one the page to the next screen.
 * restart: when this changes, the first leaf is shown again. */
export function Book({ before, after, restart, children }: { before?: Way; after?: Way; restart?: string; children: ReactNode }) {
  const [wanted, setWanted] = useState(keptLeaf); // the place is kept with the address, for whoever comes back
  const [counts, setCounts] = useState<Record<string, number>>({});
  const total = Math.max(1, ...Object.values(counts)), leaf = Math.min(wanted, total - 1);
  const report = useCallback((page: string, leaves: number) => setCounts(old => (old[page] === leaves ? old : { ...old, [page]: leaves })), []);
  const show = useCallback((to: number) => { history.replaceState({ ...history.state, leaf: to }, ""); setWanted(to); }, []);
  const begun = useRef(restart);
  useEffect(() => { if (begun.current !== restart) { begun.current = restart; show(0); } }, [restart, show]);
  const ways = useRef<HTMLElement>(null);
  const turn = (by: 1 | -1) => {
    const held = ways.current?.contains(document.activeElement);
    turnPage(by === 1 ? "forward" : "back", () => flushSync(() => show(leaf + by)), false);
    if (held && !ways.current?.contains(document.activeElement)) ways.current?.querySelector<HTMLElement>(".turner")?.focus(); // the arrow that was pressed is gone at the last leaf
  };
  const arrow = (by: 1 | -1, way?: Way) => {
    const inside = leaf + by >= 0 && leaf + by < total, className = `turner ${by === 1 ? "is-next" : "is-back"}`;
    const face = (label: string) => <>
      <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={by === 1 ? "M5 16H26M18 8L26 16L18 24" : "M27 16H6M14 8L6 16L14 24"} /></svg>
      <span className="turner-label"><span className="sr-only">{by === 1 ? "Next page: " : "Previous page: "}</span>{label}</span></>;
    if (inside) return <button type="button" onClick={() => turn(by)} className={className}>{face(`${leaf + by + 1} of ${total}`)}</button>;
    return way && <Link to={way.to} className={className}>{face(way.label)}</Link>;
  };
  const leaves = useMemo(() => ({ leaf, report, show }), [leaf, report, show]);
  return (
    <div className="desk">
      <div className="book">
        <Leaves value={leaves}>{children}</Leaves>
        <nav ref={ways} aria-label="Turn the page" className="turners">{arrow(-1, before)}{arrow(1, after)}</nav>
        {total > 1 && <p role="status" className="sr-only">Leaf {leaf + 1} of {total}</p>}
        {useContext(Boards)}
      </div>
    </div>
  );
}
/** What makes the first book a solid thing while it is closed or being opened. Empty the rest of the time. */
export const Boards = createContext<ReactNode>(null);

/** One wide page, for tables and for texts side by side. */
export const Sheet = ({ head, children }: { head: ReactNode; children: ReactNode }) => <div className="desk"><div className="sheet"><div className="running-head">{head}</div>{children}</div></div>;

/** head: the running header. folio: the page number, shown only in a spread. quietHead: the header is empty on a phone.
 * In a spread the page is one column of a text that goes on in more columns, out of sight to the right; turning a leaf moves the next one in. A page with fewer leaves than the other stays on its last.
 * whole: what is on it always fits, so it has no leaves. */
export function Page({ head, folio, quietHead = false, whole = false, children }: { head?: ReactNode; folio?: string; quietHead?: boolean; whole?: boolean; children: ReactNode }) {
  const { leaf, report, show } = useContext(Leaves), id = useId();
  const flow = useRef<HTMLDivElement>(null), [count, setCount] = useState(1), own = Math.min(leaf, count - 1);
  const step = () => flow.current!.clientWidth + parseFloat(getComputedStyle(flow.current!).columnGap);
  useLayoutEffect(() => {
    const text = flow.current;
    if (!text) return;
    let over = false;
    const measure = () => {
      if (over) return;
      const n = getComputedStyle(text).columnCount === "1" ? Math.max(1, Math.round((text.scrollWidth + step() - text.clientWidth) / step())) : 1;
      setCount(n);
      report(id, n);
    };
    measure();
    const size = new ResizeObserver(measure), words = new MutationObserver(measure);
    size.observe(text);
    words.observe(text, { subtree: true, childList: true, characterData: true, attributeFilter: ["open", "style"] });
    text.addEventListener("load", measure, true);
    void document.fonts.ready.then(measure);
    return () => { over = true; size.disconnect(); words.disconnect(); text.removeEventListener("load", measure, true); report(id, 1); };
  }, [id, report]);
  // The keyboard goes on to the next leaf by itself.
  const follow = (e: { target: Element }) => {
    if (count === 1) return;
    const to = Math.floor((e.target.getBoundingClientRect().left - flow.current!.getBoundingClientRect().left + 8) / step());
    if (to >= 0 && to < count && to !== own) show(to);
  };
  const foot = [folio, count > 1 && `${own + 1} of ${count}`].filter(Boolean).join(", ");
  return (
    <div className="page">
      {head && <div className={`running-head ${quietHead ? "max-lg:hidden" : ""}`}>{head}</div>}
      {whole ? children : <div ref={flow} onFocus={follow} className="flow" style={{ "--leaf": own } as CSSProperties}>{children}</div>}
      {foot && <p className="folio">{foot}</p>}
    </div>
  );
}

/** A line of a contents page: number, title, dots, and what the dots lead to. */
export function Entry({ number, title, lang, end, quiet = false, current = false, children }: { number: number; title: ReactNode; lang?: string; end: ReactNode; quiet?: boolean; current?: boolean; children?: ReactNode }) {
  return (
    <span className="relative grid w-full grid-cols-[var(--number,2rem)_minmax(0,1fr)] py-2 text-left font-serif text-lg">
      {current && <span aria-hidden className="ribbon absolute top-3 -left-3.5" />}
      <span className="text-muted tabular-nums">{number}</span>
      <span className="min-w-0">
        <span className="flex items-baseline gap-2">
          <span lang={lang} className={current || children ? "font-semibold" : ""}>{title}</span>
          <span aria-hidden className="leader" />
          <span className={`shrink-0 font-sans tabular-nums ${quiet ? "text-sm text-muted" : "text-base"}`}>{end}</span>
        </span>
        {children && <span className="block font-sans text-sm text-muted">{children}</span>}
      </span>
    </span>
  );
}

/** ornament: a small drawing that stands on the line. */
export function PartHeading({ number, ornament, children }: { number: number; ornament?: ReactNode; children: ReactNode }) {
  return <div className="heading flex items-end justify-between gap-3 border-b border-gold"><div className="flex min-w-0 items-baseline gap-3 pb-2"><span className="shrink-0 font-sans text-sm text-muted">Part {number}</span><h3 className="text-xl font-semibold">{children}</h3></div>{ornament}</div>;
}

/** A picture in a gold frame with its caption below. */
export function Plate({ caption, children }: { caption?: ReactNode; children: ReactNode }) {
  return <figure><div className="border border-gold p-2">{children}</div>{caption && <figcaption className="mt-2 text-center text-base text-muted">{caption}</figcaption>}</figure>;
}

/** The place in a story as a ribbon, with a mark where each scene starts. A real slider lies on top, for the keyboard and screen readers. */
export function RibbonBar({ value, max, marks = [], label, text, onSeek }: { value: number; max: number; marks?: number[]; label: string; text: string; onSeek: (value: number) => void }) {
  const percent = (n: number) => `${max ? Math.min(100, (n / max) * 100) : 0}%`;
  return (
    <div className="relative h-8 has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-cover">
      <span aria-hidden className="absolute inset-x-0 top-3 h-2 border border-muted bg-shade" />
      <span aria-hidden className="absolute top-2.5 left-0 h-3 bg-ribbon" style={{ width: percent(value), clipPath: "polygon(0 0, 100% 0, calc(100% - 7px) 50%, 100% 100%, 0 100%)" }} />
      {marks.map(m => <span key={m} aria-hidden className="absolute top-1 h-6 w-px bg-muted" style={{ left: percent(m) }} />)}
      <input type="range" min={0} max={max} step={1000} value={value} onChange={e => onSeek(Number(e.target.value))} aria-label={label} aria-valuetext={text} className="absolute inset-x-0 -inset-y-1.5 m-0 h-11 w-full cursor-pointer opacity-0" />
    </div>
  );
}

/** Progress that can't be moved by hand. */
export function InkLine({ percent, label }: { percent: number; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-2 border border-muted bg-shade">
      <div className="h-full origin-left bg-cover transition-transform duration-700 motion-reduce:transition-none" style={{ transform: `scaleX(${percent / 100})` }} />
    </div>
  );
}

/** A librarian's stamp for something that has happened, with its date when we know it. The word carries the meaning; the colour only helps. */
export function Stamp({ tone = "cover", at, children }: { tone?: "cover" | "ribbon" | "muted"; at?: string; children: ReactNode }) {
  const ink = { cover: "border-cover text-cover", ribbon: "border-ribbon text-ribbon", muted: "border-muted text-muted" }[tone];
  return (
    <span className={`inline-block rounded-xs border-2 px-3 py-1 text-center font-sans text-sm font-semibold ${ink}`}>
      {children}{at && <time dateTime={at} className="block font-normal tabular-nums"> {new Date(at).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}</time>}
    </span>
  );
}

/** A library's request slip: a heading line, then what is written on it. long: it may go on overleaf. */
export function Slip({ title = "Request slip", end, long = false, children }: { title?: string; end?: ReactNode; long?: boolean; children: ReactNode }) {
  return <div className={`slip ${long ? "may-break" : ""}`}><p className="flex justify-between gap-4 border-b-2 border-cover px-4 py-2 font-sans text-sm text-muted"><span>{title}</span>{end && <span>{end}</span>}</p><div className="p-4 sm:p-6 low:py-3">{children}</div></div>;
}

/** Lines waiting for their words: each is drawn in ink, one after the other. label is read out. */
export function Ruled({ lines = 4, label }: { lines?: number; label: string }) {
  return <div role="status"><span className="sr-only">{label}</span>{Array.from({ length: lines }, (_, i) => <div key={i} aria-hidden className="h-8 border-b border-gold"><InkStroke at={i} className={`translate-y-3 ${i === lines - 1 ? "w-1/2" : i % 2 ? "w-5/6" : "w-full"}`} /></div>)}</div>;
}

/** One stroke of the pen. at: which one it is, in the order they are drawn. */
export const InkStroke = ({ at, className = "" }: { at: number; className?: string }) => <span aria-hidden className={`ink-stroke ${className}`} style={{ "--at": at } as CSSProperties} />;

/** The oil lamp in the running header: lit for the day colours, out for the night ones. Someone comes to light it or to put it out; a second press, or any other tap or key, doesn't wait for them. */
export function Lamp() {
  const [theme, flip] = useTheme(), on = theme === "day", [scene, setScene] = useState<"light" | "out" | null>(null);
  const wick = useRef<SVGGElement>(null), button = useRef<HTMLButtonElement>(null);
  // Lighting shows the scene first and then the day. Putting out begins with the night, and the scene lies over it.
  const change = (next: "out" | null) => flushSync(() => { setScene(next); flip(); }), light = () => change(null), end = () => setScene(null);
  useEffect(() => scene === "light" ? waitForLamp(button.current!, LIGHTING, () => lampLight(wick.current!, true, light), light) : scene === "out" ? waitForLamp(button.current!, SNUFFING, end, end) : undefined, [scene]);
  const press = () => {
    if (scene) return scene === "light" ? light() : end();
    if (!canMove()) return change(null);
    if (on) lampLight(() => wick.current!, false, () => change("out")); else setScene("light");
  };
  return (
    <>
      <button ref={button} type="button" role="switch" aria-checked={on} aria-label="Reading lamp" title={on ? "Put the lamp out" : "Light the lamp"}
        onClick={press} className="-ml-2 grid h-12 w-11 shrink-0 cursor-pointer items-center justify-items-end text-cover">
        <svg viewBox="0 0 32 32" className="size-8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 17H27Q25 24 18 24H14Q7 24 5 17Z" className={on ? "fill-gold" : ""} />
          <path d="M16 24V28M10 28.500H22" />
          {on ? <><path d="M16 15Q10.500 11 16 3.500Q21.500 11 16 15Z" className="fill-gold" /><path d="M8 11L5.500 10M9.500 6L7.500 4M22.500 6L24.500 4M24 11L26.500 10" /></> : <path d="M16 17V13" />}
        </svg>
      </button>
      {scene && createPortal(<div className="lighter" data-out={scene === "out" || undefined}><LampLighter wick={wick} out={scene === "out"} /></div>, document.body)}
    </>
  );
}

/** The account: an outline before signing in, filled in after. */
export function Person({ filled }: { filled: boolean }) {
  return <svg viewBox="0 0 32 32" className="size-7 shrink-0" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden><circle cx="16" cy="11" r="5" /><path d="M6 27C6 21 10 19 16 19S26 21 26 27Z" /></svg>;
}

/** The main places, within reach of a thumb. Hidden in a spread, where the running header has them. */
export function Tabs({ items }: { items: { label: ReactNode; to?: string; onSelect?: () => void; current?: boolean }[] }) {
  const look = (current?: boolean) => `relative grid min-h-16 cursor-pointer place-items-center text-center text-sm ${current ? "font-semibold text-ink" : "text-muted"}`;
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-10 grid auto-cols-fr grid-flow-col border-t border-muted bg-dim pb-[env(safe-area-inset-bottom)] lg:hidden">
      {items.map(({ to, label, current, onSelect }, i) => to === undefined ? <button key={i} type="button" onClick={onSelect} className={look()}>{label}</button> : (
        <Link key={i} to={to} current={current} className={look(current)}>
          {current && <span aria-hidden className="absolute top-0 h-4 w-4 bg-ribbon [clip-path:polygon(0_0,100%_0,100%_100%,50%_65%,0_100%)]" />}
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}
