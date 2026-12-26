import type { ReactNode } from "react";
import { Cut, wobble } from "./engrave.tsx";
import { Lantern, OpenBook, WindowPlate } from "./plates.tsx";
import { Print } from "./print.tsx";

const GOLD = "var(--plate-gold)", RED = "var(--plate-red)", INK = "var(--plate-ink)", PAPER = "var(--plate-paper)";

/** The frontispiece, in the double rule of an engraved plate. */
export const Frontispiece = () => <div className="plate"><Print name="window" box="0 0 400 480" coarse={1.35} label="An open window above a river, with a lantern and an open book on the sill">{() => <WindowPlate />}</Print></div>;

const Leaf = ({ x, y, turn, size = 1 }: { x: number; y: number; turn: number; size?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`}><path d="M0 0Q-6 -9 0 -20Q6 -9 0 0Z" fill={PAPER} stroke={INK} strokeWidth="1" /><path d="M0 0V-17M0 -5L3 -8M0 -9L2.600 -12M0 -5L0 -5Q3.600 -10 0 -20Q6 -9 0 0Z" fill={INK} stroke={INK} strokeWidth="0.6" /></g>
);
const Blossom = ({ x, y, size = 1 }: { x: number; y: number; size?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${size})`}>
    {[0, 72, 144, 216, 288].map(a => <g key={a} transform={`rotate(${a})`}><path d="M0 -2Q-8 -7 -4 -13Q0 -11 4 -13Q8 -7 0 -2Z" fill={RED} stroke={INK} strokeWidth="0.9" /><path d="M0 -4V-9" stroke={INK} strokeWidth="0.7" /></g>)}
    <circle r="2.600" fill={GOLD} stroke={INK} strokeWidth="0.8" />
  </g>
);
/** Lying along the line under a part's name, 120 by 40: an ear of grain, a flowering branch, a fort. Any other kind of novel has a plain sprig. */
const ORNAMENTS: Record<string, () => ReactNode> = {
  "social-novel": () => <>
    <path d="M2 34Q40 34 62 24T112 13" fill="none" stroke={INK} strokeWidth="1.4" />
    {Array.from({ length: 9 }, (_, i) => [1, -1].map(s => { const x = 58 + i * 5.4, y = 25.5 - i * 1.4; return (
      <g key={`${i}${s}`} transform={`translate(${x} ${y}) rotate(${70 + s * 24})`}>
        <path d={`M0 -9L${s * 3} -24`} stroke={INK} strokeWidth="0.7" />
        <path d="M0 0Q-3.800 -5 0 -11Q3.800 -5 0 0Z" fill={i % 2 ? PAPER : GOLD} stroke={INK} strokeWidth="0.9" />
      </g>); }))}
    <Leaf x={34} y={33} turn={50} /><Leaf x={24} y={34} turn={118} size={0.8} />
  </>,
  "love-story": () => <>
    <path d="M2 35Q34 36 58 26T108 14M66 23Q74 12 84 9M40 32Q46 24 54 20" fill="none" stroke={INK} strokeWidth="1.4" />
    <Leaf x={26} y={35} turn={62} /><Leaf x={52} y={29} turn={122} size={0.9} /><Leaf x={54} y={20} turn={48} size={0.7} /><Leaf x={78} y={21} turn={128} size={0.8} />
    <Blossom x={86} y={11} size={0.72} /><Blossom x={107} y={15} size={0.95} />
  </>,
  "historical-fiction": () => <>
    <Cut d="M20 38V24H18V18H23V21H27V18H32V21H36V18H41V24H39V28H62V12H60V6H65V9H69V6H74V9H78V6H83V12H81V28H98V24H96V18H101V21H105V18H110V24H108V38Z" box={[18, 6, 92, 32]} angle={90} gap={2.2} outline={1.1} tone={x => 0.12 + ((x - 18) % 22) / 22 * 0.62} />
    <path d="M66 38V30Q71.500 23 77 30V38Z" fill={INK} /><path d="M71.500 7V-6" stroke={INK} strokeWidth="1.1" /><path d="M71.500 -6Q79 -9 88 -4Q80 -2 81 2Q77 -1 71.500 2Z" fill={RED} stroke={INK} strokeWidth="0.7" />
    <path d="M4 38H118" stroke={INK} strokeWidth="1.3" />
  </>,
};
const sprig = () => <><path d="M2 34Q44 34 66 24T112 13" fill="none" stroke={INK} strokeWidth="1.4" />{[[28, 34, 50], [44, 32, 122], [58, 27, 46], [74, 21, 120], [88, 18, 42], [104, 14, 112]].map(([x, y, a]) => <Leaf key={x} x={x!} y={y!} turn={a!} size={0.85} />)}<Leaf x={111} y={13} turn={78} size={0.6} /></>;
export const Ornament = ({ genre }: { genre: string }) => <Print name={`ornament ${ORNAMENTS[genre] ? genre : ""}`} box="0 -10 120 50" className="h-7 w-17 shrink-0 sm:h-10 sm:w-24">{ORNAMENTS[genre] ?? sprig}</Print>;

const Table = ({ y }: { y: number }) => <path d={`M4 ${y}H236M18 ${y + 5}H214M44 ${y + 10}H186M80 ${y + 15}H150`} stroke={INK} strokeWidth="1.2" />;

/** Something couldn't be fetched: the lantern has gone out, and its wick still smokes. */
export const LampOut = () => (
  <Print name="lamp out" box="24 -52 192 226" className="drawing">{() => <>
    <Table y={156} />
    <ellipse cx="128" cy="157" rx="52" ry="4" fill={INK} opacity="0.8" /><g transform="translate(120 156)"><Lantern lit={false} /></g>
    <path d="M120 33C112 18 132 10 123 -6S130 -28 121 -46M124 -2Q134 -14 129 -26" fill="none" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
  </>}</Print>
);

/** Books on a shelf, with an empty place where one is missing. */
export const Shelf = () => {
  const spines = [[18, 22, 88, RED], [41, 16, 100, ""], [58, 26, 80, GOLD], [85, 18, 94, ""], [164, 24, 92, ""], [189, 17, 82, RED]] as const;
  return (
    <Print name="shelf" box="0 14 240 122" className="drawing">{() => <>
      {spines.map(([x, w, h, flat], i) => <g key={x}>
        <Cut d={`M${x} 122V${122 - h}Q${x + w / 2} ${119 - h} ${x + w} ${122 - h}V122Z`} flat={flat || undefined} box={[x, 119 - h, w, h + 4]} angle={90} gap={2.6} tone={px => 0.08 + Math.pow(Math.abs((px - x) / w - 0.35), 1.2) * (flat ? 0.8 : 1.1)} />
        {[0.16, 0.24, 0.8].map(k => <path key={k} d={`M${x} ${122 - h + h * k}H${x + w}`} stroke={INK} strokeWidth={wobble(i + k) > 0.5 ? 1.8 : 1} />)}
      </g>)}
      <g transform="translate(143 122) rotate(13)"><Cut d="M-19 0V-86H0V0Z" box={[-19, -86, 19, 86]} angle={90} gap={2.6} tone={x => 0.1 + Math.abs(x + 12) / 22} />{[-72, -64, -14].map(y => <path key={y} d={`M-19 ${y}H0`} stroke={INK} strokeWidth="1.200" />)}</g>
      <Cut d="M4 122H236V131H4Z" box={[4, 122, 232, 9]} gap={2.4} step={12} tone={(_, y) => 0.3 + (y - 122) / 18} />
    </>}</Print>
  );
};

/** Nothing has been written yet: an open book with empty pages, and a pen beside it. */
export const EmptyBook = () => (
  <Print name="empty book" box="0 0 240 110" className="drawing">{() => <>
    <Table y={86} />
    <g transform="translate(112 40) scale(1.05)"><OpenBook blank /></g>
    <g transform="translate(196 84) rotate(24)"><Cut d="M-4 -12Q-15 -46 6 -78Q17 -44 4 -12Z" box={[-14, -78, 30, 68]} angle={36} gap={2.6} tone={x => 0.3 + x / 34} outline={1} /><path d="M5 -76Q3 -30 0 -10L-2 0L2 -9" fill="none" stroke={INK} strokeWidth="1.4" /></g>
  </>}</Print>
);

/** A drawer of a library's card catalogue, with one card pulled up: what has been asked for. */
export const CardDrawer = () => (
  <Print name="card drawer" box="0 0 240 142" className="drawing">{() => <>
    <Table y={124} />
    {[0, 1, 2, 3, 4].map(i => { const y = 30 + i * 8, up = i === 2 ? 22 : 0, x = 48 - i * 1.5, w = 144 + i * 3; return (
      <g key={i}>
        <Cut d={`M${x} ${y + 56}V${y - up}H${x + w}V${y + 56}Z`} box={[x, y - up, w, 60 + up]} gap={3} step={12} tone={(px, py) => 0.08 + (px - x) / w * 0.14 + (up ? 0 : (py - y) / 60)} outline={1} />
        <path d={`M${x + 1} ${y - up + 7}H${x + w - 1}`} stroke={RED} strokeWidth="1.4" />
        {up > 0 && <path d={`M${x + 12} ${y - up + 14}H${x + 86}M${x + 12} ${y - up + 20}H${x + 62}`} stroke={INK} strokeWidth="1.3" strokeDasharray="17 3 24 3" />}
      </g>); })}
    <Cut d="M34 74H206L202 124H38Z" box={[34, 74, 172, 50]} gap={2.8} step={8} bend={u => Math.sin(u / 21) * 1.4} tone={(x, y) => 0.32 + Math.abs(x - 96) / 260 + (y - 74) / 190} />
    <Cut d="M92 84H148V101H92Z" flat={GOLD} box={[92, 84, 56, 17]} angle={90} gap={2.6} tone={x => Math.max(0, (x - 118) / 70)} /><path d="M99 90H140M99 95H126" stroke={INK} strokeWidth="1.1" />
    <Cut d="M113 109Q120 104 127 109Q130 117 120 118Q110 117 113 109Z" flat={GOLD} box={[110, 104, 20, 15]} gap={2.2} tone={(_, y) => (y - 106) / 16} outline={1} />
  </>}</Print>
);

/** A key with a paper label: the account. */
export const LabelledKey = () => (
  <Print name="key" box="0 0 240 118" className="drawing">{() => <>
    <Table y={92} />
    <path d="M62 52Q76 82 108 78T150 84" fill="none" stroke={RED} strokeWidth="1.8" />
    <g transform="rotate(-7 120 56)">
      <Cut d="M88 47H202V57H88Z" box={[88, 47, 114, 10]} gap={2.2} tone={(_, y) => 0.08 + (y - 46) / 13} />
      <Cut d="M176 57V80H183V72H188V80H196V57Z" box={[176, 57, 20, 24]} angle={90} gap={2.4} tone={x => 0.2 + (x - 176) / 30} />
      <Cut d="M84 43H94V61H84ZM100 44H104V60H100Z" flat={GOLD} box={[84, 43, 20, 18]} angle={90} gap={2.2} tone={x => (x - 84) / 40} outline={1} />
      <path fillRule="evenodd" d="M58 26A26 26 0 1 1 57.900 26ZM58 38A14 14 0 1 0 58.100 38Z" fill={GOLD} stroke={INK} strokeWidth="1.300" />
      <path d="M36 62A24 24 0 0 0 74 68M34 55A24 24 0 0 0 38 65" fill="none" stroke={INK} strokeWidth="1.6" /><path d="M40 58A19 19 0 0 0 68 68" fill="none" stroke={INK} strokeWidth="1" />
    </g>
    <g transform="rotate(9 172 88)"><Cut d="M150 76L160 68H212V100H160L150 92Z" box={[150, 68, 62, 32]} angle={-50} gap={3} tone={x => (x - 176) / 90} /><circle cx="158" cy="84" r="2.4" fill={INK} /><path d="M168 78H203M168 85H196M168 92H188" stroke={INK} strokeWidth="1.2" strokeDasharray="14 2.500 9 2.500" /></g>
  </>}</Print>
);

/** A page that isn't there: an open book with one leaf torn out, on its way down. */
export const TornLeaf = () => (
  <Print name="torn leaf" box="0 -34 240 144" className="drawing">{() => <>
    <Table y={86} />
    <g transform="translate(108 40) scale(1.05)"><OpenBook blank /></g>
    <path d="M109 42L112 26L114 36L117 20L119 34L122 24L123 40" fill={PAPER} stroke={INK} strokeWidth="1" strokeLinejoin="round" />
    <g transform="rotate(16 178 -2)">
      <Cut d="M146 -26L150 -20L145 -13L151 -6L146 2L152 9L147 16L151 22Q176 14 208 24Q202 0 210 -24Q178 -34 146 -26Z" box={[144, -34, 68, 60]} angle={62} gap={2.8} tone={(x, y) => 0.03 + (x - 150) / 150 + (y + 20) / 260} />
      <path d="M160 -16Q180 -21 200 -15M159 -8Q180 -13 201 -7M161 0Q180 -5 190 -2" fill="none" stroke={INK} strokeWidth="1.1" strokeDasharray="13 2.400 19 2.400" />
    </g>
    <path d="M212 34Q226 30 224 18M140 -20Q132 -26 136 -34" fill="none" stroke={INK} strokeWidth="1" strokeLinecap="round" />
  </>}</Print>
);
