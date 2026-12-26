import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { canMove } from "./turn.ts";

const letters = (text: string) => Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), s => s.segment);
/** How long the pen takes to write a text. 0: it is there at once, as for everyone who asked for less motion. */
export const penTime = (text: string) => (canMove() ? Math.min(5_500, Math.max(1_100, letters(text).length * 60)) : 0);

/** A feather pen. Its nib is where move puts it, above everything, so that no page or box cuts it off. */
const Quill = ({ pen, className = "" }: { pen: RefObject<HTMLDivElement | null>; className?: string }) => createPortal(
  <div ref={pen} className={`quill ${className}`} aria-hidden>
    <svg viewBox="-6 -96 72 102" strokeLinecap="round" strokeLinejoin="round">
      <path d="M13 -24C2 -44 16 -78 57 -94C64 -74 58 -58 50 -50L53 -47C46 -36 38 -31 32 -30L33 -26C26 -22 18 -21 13 -24Z" fill="#f6eedd" stroke="#33261b" strokeWidth="1.600" />
      <path d="M13 -24C18 -48 34 -74 57 -94M17 -36L11 -42M21 -46L15 -55M28 -57L23 -68M36 -68L33 -79M18 -33L31 -32M24 -43L42 -44M32 -55L52 -57M41 -67L58 -72" fill="none" stroke="#33261b" strokeWidth="1" />
      <path d="M57 -94C64 -74 58 -58 50 -50C54 -62 56 -76 50 -89Z" fill="#9e2b35" opacity="0.75" />
      <path d="M0 0L4 -11L13 -26L16 -24L9 -9Z" fill="#cfa655" stroke="#33261b" strokeWidth="1.300" /><path d="M0 0L6 -11" stroke="#33261b" strokeWidth="0.900" />
    </svg>
  </div>, document.body);
/** Near the right edge the feather leans the other way. */
const move = (pen: HTMLElement, x: number, y: number, tilt = 0) => { pen.style.transform = `translate(${x}px, ${y}px) scaleX(${x > innerWidth - 100 ? -1 : 1}) rotate(${tilt}deg)`; };

/** Words that the pen writes onto the page, line after line, in ms. The text is all there from the start for a screen reader. */
export function Written({ text, lang, ms, className }: { text: string; lang: string; ms: number; className: string }) {
  const at = useRef<HTMLParagraphElement>(null), pen = useRef<HTMLDivElement>(null), [writing, setWriting] = useState(ms > 0);
  useLayoutEffect(() => {
    if (!writing) return;
    const el = at.current!, began = performance.now(), words = document.createRange();
    let frame = 0;
    const draw = () => {
      const part = Math.min(1, (performance.now() - began) / ms), box = el.getBoundingClientRect(), lines: { left: number; right: number; top: number; bottom: number }[] = [];
      words.selectNodeContents(el);
      for (const r of words.getClientRects()) {
        const last = lines.at(-1);
        if (!r.width) continue;
        if (last && r.top < last.top + r.height / 2) { last.right = Math.max(last.right, r.right); last.left = Math.min(last.left, r.left); } else lines.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
      }
      let left = part * lines.reduce((sum, l) => sum + l.right - l.left, 0), i = 0;
      while (i < lines.length - 1 && left > lines[i]!.right - lines[i]!.left) { left -= lines[i]!.right - lines[i]!.left; i++; }
      const line = lines[i];
      if (line) {
        const x = line.left + left, next = lines[i + 1], top = i ? (lines[i - 1]!.bottom + line.top) / 2 - box.top : -20, foot = next ? (line.bottom + next.top) / 2 - box.top : box.height + 20;
        el.style.clipPath = `polygon(-20px -20px, ${box.width + 20}px -20px, ${box.width + 20}px ${top}px, ${x - box.left}px ${top}px, ${x - box.left}px ${foot}px, -20px ${foot}px)`;
        move(pen.current!, x, line.bottom - (line.bottom - line.top) * 0.24 + Math.sin(x / 3.2) * 3.5, Math.sin(x / 9) * 6);
      }
      if (part < 1) frame = requestAnimationFrame(draw); else setWriting(false);
    };
    draw();
    return () => { cancelAnimationFrame(frame); el.style.clipPath = ""; };
  }, [writing]);
  return <><p ref={at} lang={lang} className={className}>{text}</p>{writing && <Quill pen={pen} className="quill-shown" />}</>;
}

/** The pen of a text field: it follows what is typed, and writes down what was dictated. The field needs a box around it that is `relative`, with `drawn` inside. */
export function useFieldPen(field: RefObject<HTMLTextAreaElement | null>, text: string, set: (text: string) => void) {
  const pen = useRef<HTMLDivElement>(null), copy = useRef<HTMLSpanElement>(null), typed = useRef(false), rest = useRef<{ all: string; frame: number } | null>(null), away = useRef(0);
  const [dictated, setDictated] = useState(false);
  const stop = () => { if (rest.current) cancelAnimationFrame(rest.current.frame); rest.current = null; setDictated(false); };
  useEffect(() => () => { if (rest.current) cancelAnimationFrame(rest.current.frame); clearTimeout(away.current); }, []);
  useLayoutEffect(() => {
    const el = field.current, to = copy.current, q = pen.current;
    if (!text) q?.classList.remove("quill-shown");
    if (!el || !to || !q || !(typed.current || rest.current) || !text || !canMove()) return;
    typed.current = false;
    if (rest.current) el.scrollTop = el.scrollHeight;
    // A hidden copy of the field, up to the cursor, shows where on the page that is.
    const mark = document.createElement("span"), end = rest.current ? text.length : el.selectionEnd;
    mark.textContent = "\u200b";
    to.style.width = `${el.clientWidth}px`;
    to.replaceChildren(text.slice(0, end), mark);
    const box = el.getBoundingClientRect(), from = to.getBoundingClientRect(), spot = mark.getBoundingClientRect();
    move(q, box.left + spot.left - from.left, Math.min(box.bottom, Math.max(box.top + 16, box.top + spot.bottom - from.top - el.scrollTop)) - 5);
    q.classList.add("quill-shown");
    if (!rest.current) q.firstElementChild!.animate([{ transform: "none" }, { transform: "translate(1px, 3px) rotate(-7deg)" }, { transform: "translate(2px, -1px) rotate(4deg)" }, { transform: "none" }], 260);
    clearTimeout(away.current);
    away.current = window.setTimeout(() => q.classList.remove("quill-shown"), 1_600);
  }, [text]);
  return {
    dictated, stop,
    typing: (now: string) => { typed.current = true; set(now); },
    /** Everything that was dictated, though the pen may still be writing. */
    all: () => rest.current?.all ?? text,
    dictate: (before: string, all: string) => {
      stop();
      const added = letters(all.slice(before.length)), ms = penTime(added.join("")), began = performance.now();
      if (!ms || !all.startsWith(before)) return set(all);
      const step = () => {
        const part = Math.min(1, (performance.now() - began) / ms);
        set(before + added.slice(0, Math.ceil(part * added.length)).join(""));
        if (part < 1) rest.current!.frame = requestAnimationFrame(step); else requestAnimationFrame(stop);
      };
      rest.current = { all, frame: requestAnimationFrame(step) };
      setDictated(true);
    },
    drawn: (lang: string) => <><span ref={copy} lang={lang} aria-hidden className="field on-lines invisible pointer-events-none absolute top-0 left-0 whitespace-pre-wrap wrap-break-word" /><Quill pen={pen} /></>,
  };
}
