import type { CSSProperties } from "react";
import type { Book } from "../../shared/api.ts";
import { wobble } from "./engrave.tsx";
import { GenrePlate } from "./plates.tsx";
import { Print } from "./print.tsx";

const seedOf = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7);
type Bound = Pick<Book, "id" | "genre" | "originalLanguage">;

const dots = (r: number, ...at: [number, number][]) => at.map(([x, y]) => `<circle cx='${x}' cy='${y}' r='${r}' fill='#C' stroke='none'/>`).join("");
const line = (d: string, extra = "") => `<path d='${d}' ${extra}/>`;
const leaf = (x: number, y: number, turn: number) => `<path d='M0 0Q-5 -6 0 -14Q5 -6 0 0Z' transform='translate(${x} ${y}) rotate(${turn})'/>`;
/** The paper on the boards is printed or woven as cloth is where the book was written. One repeat each: width, height, and what is drawn in it. */
const CLOTH: Record<string, [number, number, string]> = {
  // Hindi: Bagru block print, a small sprig in staggered rows
  hi: [40, 48, [[10, 20], [30, 44]].map(([x, y]) => line(`M${x} ${y}V${y! - 9}`) + leaf(x!, y! - 7, 0) + leaf(x!, y! - 2, 58) + leaf(x!, y! - 2, -58)).join("") + dots(1.3, [30, 14], [10, 38])],
  // Bengali: kantha, running stitches in rings
  bn: [44, 44, [20, 14, 8].map(r => line(`M22 ${22 - r}L${22 + r} 22L22 ${22 + r}L${22 - r} 22Z`, "stroke-dasharray='4 3'")).join("") + line("M0 6L6 0M38 0L44 6M0 38L6 44M38 44L44 38", "stroke-dasharray='4 3'") + dots(1.6, [22, 22], [0, 0], [44, 0], [0, 44], [44, 44])],
  // English: trailing chintz, as it was printed on the Coromandel coast for England
  en: [44, 64, line("M12 0C-4 16 34 16 22 32S-2 48 12 64") + leaf(8, 12, -70) + leaf(25, 22, 70) + leaf(14, 42, -60) + leaf(8, 56, 80) + dots(2.4, [36, 12], [36, 48]) + line("M24 16Q30 10 34 12M12 44Q24 42 34 48")],
  // Gujarati: bandhani, rings of tied dots
  gu: [40, 40, dots(1.5, ...Array.from({ length: 8 }, (_, i) => [20 + 10 * Math.cos(i * Math.PI / 4), 20 + 10 * Math.sin(i * Math.PI / 4)].map(n => Math.round(n * 10) / 10) as [number, number]), [20, 20], [0, 0], [40, 0], [0, 40], [40, 40], [20, 0], [0, 20], [40, 20], [20, 40])],
  // Marathi: khun, a close weave of small lozenges
  mr: [24, 24, line("M12 3L21 12L12 21L3 12Z") + dots(1.8, [12, 12]) + dots(1.2, [0, 0], [24, 0], [0, 24], [24, 24])],
  // Kannada: kasuti, stepped lines of counted stitches
  kn: [40, 40, line("M0 20H5V15H10V10H15V5H25V10H30V15H35V20H40M0 26H5V31H10V36H15V40M40 26H35V31H30V36H25V40") + line("M16 22H24M20 18V26")],
  // Malayalam: kasavu, plain cloth with paired bands
  ml: [30, 30, line("M7 0V30", "stroke-width='4'") + line("M12 0V30M22 0V30") + dots(1, [17, 8], [17, 23])],
  // Odia: ikat, with edges that feather
  od: [44, 40, [0, 5, 10, 15].map(i => line(`M${22 - 18 + i} ${20 - i}V${20 + i + 1}M${22 + 18 - i} ${20 - i}V${20 + i + 1}`, "stroke-width='2.4' stroke-dasharray='3 1'")).join("") + line("M0 2V6M44 2V6M0 34V38M44 34V38M22 14V26", "stroke-width='2.4'")],
  // Punjabi: phulkari, flowers of straight darning stitches
  pa: [44, 44, [0, 90, 180, 270].map(a => `<path d='M22 19L15 12M22 15L18 11M22 19L29 12M22 15L26 11M22 19V7' transform='rotate(${a} 22 22)' stroke-width='1.8'/>`).join("") + line("M0 4V0H4M40 0H44V4M44 40V44H40M4 44H0V40")],
  // Tamil: the checks of Chettinad
  ta: [36, 36, line("M6 0V36M0 6H36", "stroke-width='4'") + line("M12 0V36M0 12H36M26 0V36M0 26H36", "stroke-width='0.8'")],
  // Telugu: kalamkari, curls drawn with a pen
  te: [48, 48, line("M8 40C8 22 26 22 26 34S12 36 16 28M8 40Q20 48 30 42M32 16C32 -2 50 0 48 12") + line("M0 12C0 20 -8 20 -4 8M32 16Q40 24 48 18M0 18L6 14") + leaf(30, 42, 60) + leaf(10, 26, -30) + leaf(34, 8, -40) + dots(1.6, [20, 10], [40, 34])],
};
const cloths = new Map<string, string>();
function cloth(language: string) {
  let made = cloths.get(language);
  if (made === undefined) {
    const [w, h, drawn] = CLOTH[language.split("-")[0]!.replace(/^or$/, "od")] ?? CLOTH["hi"]!;
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}' width='${w}' height='${h}'><g fill='none' stroke='#C' stroke-width='1.3' stroke-linecap='round' opacity='.42'>${drawn}</g></svg>`;
    cloths.set(language, made = `url("data:image/svg+xml,${encodeURIComponent(svg.replaceAll("#C", "#e8cf9a"))}")`);
  }
  return made;
}

/** The kind of novel gives the colour and the scene, the language the cloth, and the book itself the place of the sun, the trees and the size of the pattern. */
const binding = ({ id, genre, originalLanguage }: Bound) =>
  ({ "--ground": `var(--board-${genre?.id ?? "other"}, var(--board-other))`, "--cloth": cloth(originalLanguage), "--repeat": `${(15 + wobble(seedOf(id)) * 5).toFixed(1)}%` }) as CSSProperties;

/** A book's own cover, small, as it lies beside its line in the contents. It is a thing, so by night it is dimmed and never cut the other way round. */
export function SmallCover({ book }: { book: Bound }) {
  return <span aria-hidden data-travels={`cover ${book.id}`} className="small-cover"><span className="binding" style={binding(book)}><Scene book={book} coarse={2.2} size="small" /></span></span>;
}
const Scene = ({ book, coarse, size }: { book: Bound; coarse: number; size: string }) => (
  <Print name={`cover ${book.id} ${size}`} box="0 0 200 240" coarse={coarse} onCover className="print">{() => <GenrePlate genre={book.genre?.id ?? ""} seed={seedOf(book.id)} />}</Print>
);

/** The same book as a solid thing: two boards with their edges, a spine and the cut edges of the pages. Everything written on it is also beside it, so it is only a picture. */
export function Volume({ book }: { book: Book }) {
  const name = book.titleNative ?? book.title, lang = book.titleNative ? book.originalLanguage : undefined;
  return (
    <div aria-hidden data-travels={`cover ${book.id}`} className="volume">
      <div className="volume-body" style={binding(book)}>
        <i className="lies" /><i className="back" /><i className="cut fore" /><i className="cut foot" /><i className="cut head" />
        <i className="edge edge-fore" /><i className="edge edge-fore far" /><i className="edge edge-foot" /><i className="edge edge-foot far" />
        <div className="spine"><span lang={lang}>{name}</span></div>
        <div className="front">
          <div className="binding">
            <span className="label"><b lang={lang} className={name.length > 26 ? "is-long" : name.length > 11 ? "is-wide" : ""}>{name}</b><span>{book.author.name}</span></span>
            <Scene book={book} coarse={1.25} size="large" />
          </div>
        </div>
      </div>
    </div>
  );
}
