import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTheme } from "../theme.ts";
import { Coarse, WhiteLine } from "./engrave.tsx";

/** Drawings that have been made on this visit, each kept as one picture. A drawing is hundreds of shapes: too many to draw again on every visit to a screen, or to copy for the page turn. */
const prints = new Map<string, HTMLImageElement>();
const COLOURS = ["--plate-paper", "--plate-ink", "--plate-gold", "--plate-red"];

function keep(name: string, svg: SVGSVGElement) {
  if (prints.has(name) || !svg.clientWidth) return;
  const copy = svg.cloneNode(true) as SVGSVGElement, seen = getComputedStyle(svg), picture = new Image();
  copy.removeAttribute("class");
  copy.setAttribute("width", String(svg.clientWidth));
  copy.setAttribute("height", String(svg.clientHeight));
  copy.setAttribute("style", COLOURS.map(c => `${c}:${seen.getPropertyValue(c)}`).join(";"));
  picture.src = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: "image/svg+xml" }));
  picture.decode().then(() => prints.set(name, picture), () => URL.revokeObjectURL(picture.src));
}

/** The picture of a drawing, for a copy of the page. */
export const printOf = (svg: Element) => prints.get((svg as SVGElement).dataset.print ?? "");

type Props = { name: string; box: string; coarse?: number; className?: string; label?: string; onCover?: boolean; children: () => ReactNode };
/** An engraving: black line by day, white line by night. onCover: it is printed on a thing, which is never cut the other way round. */
export function Print({ name, box, coarse = 1, className, label, onCover = false, children }: Props) {
  const [theme] = useTheme(), night = theme === "night" && !onCover, id = `${name} ${night ? "night" : "day"}`;
  const svg = useRef<SVGSVGElement>(null), [made] = useState(() => new Map<string, HTMLImageElement | undefined>());
  if (!made.has(id)) made.set(id, prints.get(id)); // decided once, so that a drawing on show is never swapped
  const ready = made.get(id);
  useEffect(() => {
    if (ready) return;
    const t = setTimeout(() => { if (svg.current) keep(id, svg.current); }, 600); // once the screen is still
    return () => clearTimeout(t);
  }, [id, ready]);
  if (ready) return <img src={ready.src} alt={label ?? ""} decoding="sync" className={className} />;
  return <WhiteLine value={night}><Coarse value={coarse}><svg ref={svg} viewBox={box} preserveAspectRatio="xMidYMid slice" data-print={id} className={className} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>{children()}</svg></Coarse></WhiteLine>;
}
