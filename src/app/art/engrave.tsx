import { createContext, useContext, useId, useMemo } from "react";

/** How dark the plate is at a point: 0 is bare paper, 1 is solid ink. */
export type Tone = (x: number, y: number) => number;
type Lines = { box: [x: number, y: number, w: number, h: number]; gap?: number; angle?: number; tone: Tone; bend?: (along: number, across: number) => number; step?: number };

/** By night a plate is cut the other way round, as white-line wood engraving: the lines carry the light instead of the dark. */
export const WhiteLine = createContext(false);

/** How much coarser than usual the lines are cut, for a plate that is printed small. */
export const Coarse = createContext(1);

/** Shading as an engraver does it: parallel lines that swell where it is dark and thin out to nothing in the light. */
export function hatch({ box: [x, y, w, h], gap = 3.2, angle = 0, tone, bend, step = 5 }: Lines, invert = false): string {
  const a = (angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), cx = x + w / 2, cy = y + h / 2;
  const across = (Math.abs(w * s) + Math.abs(h * c)) / 2 + gap, along = (Math.abs(w * c) + Math.abs(h * s)) / 2 + step;
  let d = "";
  for (let v = -across; v <= across; v += gap) {
    let top: string[] = [], bottom: string[] = [];
    const end = () => { if (top.length > 1) d += `M${top.join("L")}L${bottom.reverse().join("L")}Z`; top = []; bottom = []; };
    for (let u = -along; u <= along; u += step) {
      const vv = v + (bend?.(u, v) ?? 0), px = cx + u * c - vv * s, py = cy + u * s + vv * c;
      const dark = Math.max(0, Math.min(1, tone(px, py))), t = invert ? 0.92 - dark : dark;
      if (t < 0.06) { end(); continue; }
      const half = (t * gap * 0.8) / 2;
      top.push(`${(px + s * half).toFixed(1)} ${(py - c * half).toFixed(1)}`);
      bottom.push(`${(px - s * half).toFixed(1)} ${(py + c * half).toFixed(1)}`);
    }
    end();
  }
  return d;
}

/** Shading already worked out: the same cover is drawn in the contents and on its volume. */
const cut = new Map<string, string>();

/** One cut shape: a flat colour or bare paper, its shading, and its outline. The flat colour sits slightly off, as in a two-block print. */
export function Cut({ d, flat, outline = 1.2, cross, ...lines }: Partial<Lines> & { d: string; flat?: string; outline?: number; cross?: number }) {
  const id = useId(), white = useContext(WhiteLine), coarse = useContext(Coarse);
  const { box, tone, angle, bend, step } = lines, gap = (lines.gap ?? 3.2) * coarse;
  const shade = useMemo(() => {
    if (!box || !tone) return "";
    const [x, y, w, h] = box, key = [d, gap, angle, cross, white, tone(x + w * 0.3, y + h * 0.4), tone(x + w * 0.8, y + h * 0.9)].join();
    let lines = cut.get(key);
    if (lines === undefined) cut.set(key, lines = hatch({ box, tone, gap, angle, bend, step }, white) + (cross === undefined ? "" : hatch({ box, gap, bend, step, angle: cross, tone: (px, py) => (tone(px, py) - 0.5) * 1.3 })));
    return lines;
  }, [d, white, coarse]);
  return (
    <g>
      <path d={d} fill="var(--plate-paper)" />
      {flat && <path d={d} fill={flat} transform="translate(1.1 0.9)" />}
      {shade && <><clipPath id={id}><path d={d} /></clipPath><path d={shade} fill="var(--plate-ink)" clipPath={`url(#${id})`} /></>}
      {outline > 0 && <path d={d} fill="none" stroke="var(--plate-ink)" strokeWidth={outline * Math.sqrt(coarse)} strokeLinejoin="round" />}
    </g>
  );
}

/** Even, repeatable irregularity, so that a drawing is the same each time it is made. */
export const wobble = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
export const near = (x: number, y: number, cx: number, cy: number, r: number) => Math.min(1, Math.hypot(x - cx, y - cy) / r);
