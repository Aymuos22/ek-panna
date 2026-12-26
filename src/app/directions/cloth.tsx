import { useId } from "react";
import type { Book } from "../../shared/api.ts";
import { wobble } from "../art/engrave.tsx";

/* Dyes for the cloth, all mixed from the app's own ink, brown, red, gold and paper. */
const CREAM = "#efe4cb", BROWN = "#5a301a", RED = "#822832", INK = "#2b2420", GOLD = "#c29d55";
export type Dye = { ground: string; main: string; accent: string };
type Bound = Pick<Book, "id" | "genre" | "originalLanguage">;
const seedOf = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7);

/** The kind of novel picks the dye, and the language how it is used: Hindi and historical cloth is dyed dark, the rest may stay undyed. */
export function dyeOf({ genre, originalLanguage }: Bound): Dye {
  const dye = { "love-story": RED, "historical-fiction": INK }[genre?.id ?? ""] ?? BROWN;
  const undyed = (originalLanguage.startsWith("bn") && dye === BROWN) || originalLanguage.startsWith("en");
  return undyed ? { ground: CREAM, main: dye, accent: GOLD } : { ground: dye, main: CREAM, accent: GOLD };
}

const Ear = ({ main, accent }: Dye) => (
  <g>
    <path d="M0 30Q3 8 0 -22" fill="none" stroke={main} strokeWidth="1.6" />
    {Array.from({ length: 8 }, (_, i) => [1, -1].map(s => { const y = 6 - i * 4.7, k = 1 - i * 0.05; return <g key={`${i}${s}`}>
      <path d={`M${s * 6 * k} ${y - 9}L${s * 13 * k} ${y - 21}`} stroke={main} strokeWidth="0.7" />
      <path d={`M0 ${y}Q${s * 7.5 * k} ${y - 1} ${s * 7 * k} ${y - 9.5}Q${s * 1.5} ${y - 7} 0 ${y}Z`} fill={i % 2 ? main : accent} />
    </g>; }))}
    <path d="M0 -29Q2.600 -35 0 -41Q-2.600 -35 0 -29ZM0 -40V-50" fill={main} stroke={main} strokeWidth="0.7" />
    <path d="M1 24Q16 20 19 5Q6 9 1 24ZM1 28Q-14 26 -20 12Q-6 13 1 28Z" fill={main} />
  </g>
);
const Bloom = ({ x, y, r, turn, dye: { main, accent, ground } }: { x: number; y: number; r: number; turn: number; dye: Dye }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${r / 14})`}>
    {[0, 72, 144, 216, 288].map(a => <g key={a} transform={`rotate(${a})`}><path d="M0 -2Q-9 -8 -3 -15Q3 -17 6 -11Q6 -5 0 -2Z" fill={main} /><path d="M0.500 -5L1.500 -11" stroke={ground} strokeWidth="1" /></g>)}
    <circle r="2.800" fill={accent} />
  </g>
);
const Pair = ({ dye }: { dye: Dye }) => (
  <g>
    <path d="M0 32Q-2 12 -9 -4M0 32Q4 6 12 -14" fill="none" stroke={dye.main} strokeWidth="1.6" />
    <path d="M-1 20Q-16 20 -21 8Q-7 7 -1 20ZM3 14Q17 14 22 2Q9 2 3 14Z" fill={dye.accent} />
    <Bloom x={-11} y={-10} r={12} turn={-14} dye={dye} /><Bloom x={13} y={-23} r={13} turn={20} dye={dye} />
  </g>
);
const Star = ({ dye: { main, accent, ground } }: { dye: Dye }) => (
  <g>
    {[0, 45].map(a => <rect key={a} x="-18" y="-18" width="36" height="36" transform={`rotate(${a})`} fill={main} />)}
    <circle r="15" fill={ground} />
    {Array.from({ length: 8 }, (_, i) => <path key={i} d="M0 -3Q-4.500 -9 0 -14Q4.500 -9 0 -3Z" transform={`rotate(${i * 45})`} fill={i % 2 ? main : accent} />)}
    {Array.from({ length: 8 }, (_, i) => <circle key={i} r="1.700" cy="-29" transform={`rotate(${i * 45 + 22.5})`} fill={accent} />)}
  </g>
);

/** The figure printed on the cloth: an ear of grain for social novels, two flowers on a stem for love stories, a star for history. */
function Figure({ genre, dye }: { genre: string; dye: Dye }) {
  if (genre === "love-story") return <Pair dye={dye} />;
  if (genre === "historical-fiction") return <Star dye={dye} />;
  return <Ear {...dye} />;
}

/** The cloth of a book, 300 by 420 with its border, or as an endless field. The language sets how it is made:
 * Bengali as kantha, rows of running stitch; English as trailing chintz; the others as Bagru block print. */
export function Cloth({ book, border = true }: { book: Bound; border?: boolean }) {
  const id = useId(), dye = dyeOf(book), genre = book.genre?.id ?? "", seed = seedOf(book.id);
  const kind = book.originalLanguage.startsWith("bn") ? "kantha" : book.originalLanguage.startsWith("en") ? "chintz" : "block";
  const [w, h] = kind === "kantha" ? [96, 124] : kind === "chintz" ? [100, 156] : [76, 108];
  const scale = 0.86 + wobble(seed) * 0.2;
  const at = (x: number, y: number, k = 0, s = 1) => <g key={`${x} ${y}`} transform={`translate(${x} ${y}) rotate(${k}) scale(${s})`}><Figure genre={genre} dye={dye} /></g>;
  const lozenge = (cx: number, cy: number, k: number) => `M${cx} ${cy - (h / 2) * k}L${cx + (w / 2) * k} ${cy}L${cx} ${cy + (h / 2) * k}L${cx - (w / 2) * k} ${cy}Z`;
  const corners = [[0, 0], [w, 0], [0, h], [w, h]] as const;
  return (
    <svg viewBox="0 0 300 420" preserveAspectRatio="xMidYMid slice" className="block size-full" aria-hidden>
      <defs>
        <pattern id={id} width={w} height={h} patternUnits="userSpaceOnUse" patternTransform={`translate(150 210) scale(${scale})`}>
          {kind === "block" && <>
            {[[w / 2, h / 2], ...corners].map(([x, y]) => at(x!, y! + 4, 0, 0.82))}
            {Array.from({ length: 10 }, (_, i) => [1, -1].map(s => [0, 1].map(k => { const t = (i + 0.5) / 10; return <circle key={`${i}${s}${k}`} cx={w / 2 + (s * t * w) / 2} cy={k ? t * (h / 2) : h - t * (h / 2)} r="1.300" fill={dye.accent} />; })))}
          </>}
          {kind === "kantha" && <>
            {[[w / 2, h / 2], ...corners].map(([x, y]) => [0.98, 0.86, 0.74, 0.62, 0.5].map((k, i) => <path key={`${x}${y}${k}`} d={lozenge(x!, y!, k)} fill="none" stroke={i === 0 ? dye.accent : dye.main} strokeWidth={i === 0 ? 2 : 1.3} strokeDasharray={i === 0 ? "6 3" : "4.500 3.500"} strokeDashoffset={i * 2.4} opacity={i === 0 ? 1 : 0.72} />))}
            {[[w / 2, h / 2], ...corners].map(([x, y]) => at(x!, y! + (genre === "historical-fiction" ? 0 : 3), 0, 0.58))}
          </>}
          {kind === "chintz" && <>
            <path d={`M30 0C-6 ${h * 0.25} 66 ${h * 0.25} 30 ${h * 0.5}S66 ${h * 0.75} 30 ${h}`} fill="none" stroke={dye.main} strokeWidth="2.200" />
            {[[30, 20, -40], [44, 66, 150], [18, 100, -70], [40, 138, 130]].map(([x, y, a]) => <path key={y} d="M0 0Q-9 -8 -2 -22Q9 -12 0 0Z" transform={`translate(${x} ${y}) rotate(${a})`} fill={dye.accent} />)}
            {at(74, 44, 24, 0.86)}{at(80, 122, -18, 0.8)}{at(-20, 122, -18, 0.8)}
            <path d={`M38 78Q56 74 68 64M22 112Q50 150 72 146`} fill="none" stroke={dye.main} strokeWidth="1.300" />
            {[[10, 52], [94, 84], [56, 6], [56, 100], [2, 146]].map(([x, y]) => <circle key={y} cx={x} cy={y} r="2" fill={dye.main} />)}
          </>}
        </pattern>
        <pattern id={`${id}edge`} width="12" height="12" patternUnits="userSpaceOnUse"><path d="M0 12L6 1L12 12Z" fill={dye.main} /></pattern>
      </defs>
      <rect width="300" height="420" fill={dye.ground} />
      <rect width="300" height="420" fill={`url(#${id})`} />
      {border && [[0, 0, 0], [180, 300, 420]].map(([a, x, y]) => (
        <g key={a} transform={`translate(${x} ${y}) rotate(${a})`}>
          <rect width="300" height="34" fill={dye.ground} /><rect y="6" width="300" height="12" fill={`url(#${id}edge)`} transform="translate(0 0)" />
          <path d="M0 4H300M0 22H300M0 32H300" stroke={dye.main} strokeWidth="1.400" /><path d="M0 27H300" stroke={dye.accent} strokeWidth="3" strokeDasharray="0 7" strokeLinecap="round" />
        </g>
      ))}
    </svg>
  );
}
export const plateSeed = seedOf;
