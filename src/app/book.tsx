import { type CSSProperties, type ReactNode, createContext, useContext } from "react";
import { flushSync } from "react-dom";
import { useTheme } from "./theme.ts";
import { lampLight } from "./turn.ts";
import { Link } from "./ui.tsx";

/** One page on a phone, two facing pages from 1024px. Give it two Pages. */
export function Book({ children }: { children: ReactNode }) {
  return <div className="desk"><div className="book">{children}{useContext(Boards)}</div></div>;
}
/** What makes the first book a solid thing while it is closed or being opened. Empty the rest of the time. */
export const Boards = createContext<ReactNode>(null);

/** One wide page, for tables and for texts side by side. */
export const Sheet = ({ head, children }: { head: ReactNode; children: ReactNode }) => <div className="desk"><div className="sheet"><div className="running-head">{head}</div>{children}</div></div>;

/** head: the running header. folio: the page number, shown only in a spread. quietHead: the header is empty on a phone. */
export function Page({ head, folio, quietHead = false, children }: { head?: ReactNode; folio?: string; quietHead?: boolean; children: ReactNode }) {
  return <div className="page">{head && <div className={`running-head ${quietHead ? "max-lg:hidden" : ""}`}>{head}</div>}{children}{folio && <p className="folio">{folio}</p>}</div>;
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
  return <div className="flex items-end justify-between gap-3 border-b border-gold"><div className="flex min-w-0 items-baseline gap-3 pb-2"><span className="shrink-0 font-sans text-sm text-muted">Part {number}</span><h3 className="text-xl font-semibold">{children}</h3></div>{ornament}</div>;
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

/** A library's request slip: a heading line, then what is written on it. */
export function Slip({ title = "Request slip", end, children }: { title?: string; end?: ReactNode; children: ReactNode }) {
  return <div className="slip"><p className="flex justify-between gap-4 border-b-2 border-cover px-4 py-2 font-sans text-sm text-muted"><span>{title}</span>{end && <span>{end}</span>}</p><div className="p-4 sm:p-6">{children}</div></div>;
}

/** Lines waiting for their words: each is drawn in ink, one after the other. label is read out. */
export function Ruled({ lines = 4, label }: { lines?: number; label: string }) {
  return <div role="status"><span className="sr-only">{label}</span>{Array.from({ length: lines }, (_, i) => <div key={i} aria-hidden className="h-8 border-b border-gold"><InkStroke at={i} className={`translate-y-3 ${i === lines - 1 ? "w-1/2" : i % 2 ? "w-5/6" : "w-full"}`} /></div>)}</div>;
}

/** One stroke of the pen. at: which one it is, in the order they are drawn. */
export const InkStroke = ({ at, className = "" }: { at: number; className?: string }) => <span aria-hidden className={`ink-stroke ${className}`} style={{ "--at": at } as CSSProperties} />;

/** A reading lamp: on for the day colours, off for the night ones. */
export function Lamp() {
  const [theme, flip] = useTheme(), on = theme === "day";
  return (
    <button type="button" role="switch" aria-checked={on} aria-label="Reading lamp" title={on ? "Turn the lamp off" : "Turn the lamp on"}
      onClick={e => lampLight(e.currentTarget, !on, () => flushSync(flip))} className="-ml-2 grid h-12 w-11 shrink-0 cursor-pointer items-center justify-items-end text-cover">
      <svg viewBox="0 0 32 32" className="size-8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {on && <path d="M8 16H24L29 28H3Z" className="fill-gold stroke-none opacity-30" />}
        <path d="M12 5H20L24 16H8Z" className={on ? "fill-gold" : ""} />
        <path d="M16 16V27M11 28H21" />
        <path d={on ? "M21 16V22" : "M21 16V20"} strokeWidth="1.2" />
        {on && <path d="M5 11L2 10M7 5L5 3M25 5L27 3M27 11L30 10" />}
      </svg>
    </button>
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
