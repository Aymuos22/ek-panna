import type { ReactNode } from "react";
import { Cut, near, wobble } from "./engrave.tsx";

const GOLD = "var(--plate-gold)", RED = "var(--plate-red)", INK = "var(--plate-ink)";
const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y}H${x + w}V${y + h}H${x}Z`;

/** A hurricane lantern, standing on 0,0 and 152 high. */
export function Lantern({ lit = true }: { lit?: boolean }) {
  const tube = "M-30 -22C-47 -30 -45 -60 -43 -84Q-40 -108 -10 -110";
  const metal = (x: number) => 0.2 + Math.abs(x + 8) / 46;
  return (
    <g>
      <path d="M-43 -84Q-46 -150 0 -152Q46 -150 43 -84" fill="none" stroke={INK} strokeWidth="1.6" />
      {[1, -1].map(side => <g key={side} transform={`scale(${side} 1)`}><path d={tube} fill="none" stroke={INK} strokeWidth="8" /><path d={tube} fill="none" stroke="var(--plate-paper)" strokeWidth="5.4" /><path d={tube} fill="none" stroke={INK} strokeWidth="1" transform="translate(-1.4 0)" /></g>)}
      <path d="M-14 -36Q-36 -64 -12 -92H12Q36 -64 14 -36Z" fill={lit ? GOLD : "var(--plate-paper)"} opacity={lit ? 0.55 : 1} />
      {lit ? <path d="M0 -76Q10 -57 0 -45Q-10 -57 0 -76Z" fill={GOLD} stroke={INK} strokeWidth="1" /> : <path d="M-3 -38V-47H3V-38" fill={INK} stroke={INK} strokeWidth="1" />}
      <path d="M-14 -36Q-36 -64 -12 -92H12Q36 -64 14 -36Z" fill="none" stroke={INK} strokeWidth="1.4" />
      <path d="M-17 -54Q-20 -68 -12 -82M16 -46Q22 -58 20 -68" fill="none" stroke={INK} strokeWidth="0.9" />
      <Cut d="M-14 -28V-37H14V-28Z" box={[-14, -37, 28, 9]} angle={90} gap={2.4} tone={metal} />
      <Cut d="M-16 -91H16L12 -102H9L7 -114H14L8 -121H-8L-14 -114H-7L-9 -102H-12Z" box={[-16, -121, 32, 30]} angle={90} gap={2.4} tone={metal} />
      <Cut d="M-34 0Q-39 -4 -36 -14Q-34 -26 -20 -28H20Q34 -26 36 -14Q39 -4 34 0Z" box={[-40, -28, 80, 28]} angle={90} gap={2.6} tone={metal} />
    </g>
  );
}

/** An open book lying on a table, seen from the reader's side. 180 wide. */
export function OpenBook({ blank = false }: { blank?: boolean }) {
  const page = "M0 0Q-35 -17 -76 -5L-90 34Q-42 19 0 38Z";
  return (
    <g>
      <Cut d="M-90 34Q-42 19 0 38Q42 19 90 34V42Q42 28 0 47Q-42 28 -90 42Z" box={[-90, 18, 180, 30]} gap={2} tone={() => 0.5} />
      {[1, -1].map(side => (
        <g key={side} transform={`scale(${side} 1)`}>
          <Cut d={page} box={[-90, -18, 90, 58]} angle={70} gap={2.6} tone={x => 0.62 + x / 34} />
          {!blank && [0, 1, 2, 3, 4, 5].map(i => { const y = 3 + i * 5.2, x = 13 + i * 0.4; return <path key={i} d={`M${-x} ${y}Q${-40 - i} ${y - 13} ${-68 - i * 1.7} ${y - 6}`} fill="none" stroke={INK} strokeWidth="1.1" strokeDasharray={i === 5 ? "26 90" : `${17 + wobble(i) * 14} 2.4 ${9 + wobble(i + 3) * 12} 2.4`} />; })}
        </g>
      ))}
      <path d="M2 2Q8 22 5 40L9 62L12.500 57L17 61Q11 30 5 2Z" fill={RED} />
    </g>
  );
}

function Boat({ x, y, size = 1, sail = RED }: { x: number; y: number; size?: number; sail?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M-3 -4V-52" stroke={INK} strokeWidth="1.5" />
      <Cut d="M-1 -50Q22 -34 19 -9Q8 -13 -1 -10Z" flat={sail} box={[-2, -52, 24, 44]} angle={80} gap={3} tone={px => 0.05 + px / 40} outline={1} />
      <Cut d="M-34 -9Q-20 -1 0 -1Q22 -1 38 -13Q30 9 14 9H-14Q-28 7 -34 -9Z" box={[-36, -14, 76, 24]} gap={2.4} tone={(_, py) => 0.6 + py / 30} outline={1.1} />
      <path d="M-24 -4Q-22 -18 -10 -17Q-6 -16 -5 -3Z" fill={INK} />
    </g>
  );
}

const ripples = (cx: number, top: number) => (x: number, y: number) => {
  const deep = (y - top) / 90, shine = Math.max(0, 1 - Math.abs(x - cx) / (10 + deep * 34));
  return 0.34 + deep * 0.3 + Math.sin(x / (7 + deep * 9) + y * 1.9) * 0.2 - shine * 0.55;
};
const crown = (x: number, y: number, r: number, seed: number) => {
  let d = "";
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 7 - 0.2, q = r * (0.86 + wobble(seed + i) * 0.26); d += `${i ? "Q" : "M"}${i ? `${(x + Math.cos(a - 0.29) * q * 1.2).toFixed(1)} ${(y + Math.sin(a - 0.29) * q * 0.96).toFixed(1)} ` : ""}${(x + Math.cos(a) * q).toFixed(1)} ${(y + Math.sin(a) * q * 0.8).toFixed(1)}`; }
  return `${d}Z`;
};
const Tree = ({ x, y, r, seed }: { x: number; y: number; r: number; seed: number }) => (
  <g>
    <path d={`M${x - r * 0.12} ${y}Q${x - r * 0.02} ${y - r * 0.8} ${x - r * 0.3} ${y - r * 1.3}L${x} ${y - r}L${x + r * 0.3} ${y - r * 1.4}Q${x + r * 0.08} ${y - r * 0.7} ${x + r * 0.16} ${y}Z`} fill={INK} />
    {[[-0.62, 1.42, 0.62], [0.66, 1.5, 0.6], [-0.02, 1.95, 0.84]].map(([dx, dy, k], i) => { const cx = x + dx! * r, cy = y - dy! * r, q = r * k!; return (
      <Cut key={i} d={crown(cx, cy, q, seed + i * 5)} box={[cx - q * 1.4, cy - q * 1.3, q * 2.8, q * 2.6]} angle={-38} gap={2.3} step={2.5} outline={0.9}
        tone={(px, py) => 0.4 + (px - cx) / q * 0.24 + (py - cy) / q * 0.36 + Math.sin(px / 2.1) * Math.sin(py / 1.9) * 0.2} />); })}
  </g>
);

/** The frontispiece: an open window with louvred shutters above a river, and on the sill a lantern and an open book. 400 by 480. */
export function WindowPlate({ sill = true }: { sill?: boolean }) {
  const sun = { x: 206, y: 128 };
  const shutter = (x: number) => (
    <g key={x}>
      <Cut d={rect(x, 24, 78, 316)} box={[x, 24, 78, 316]} angle={90} gap={2.6} tone={() => 0.42} />
      {Array.from({ length: 21 }, (_, i) => <Cut key={i} d={rect(x + 10, 34 + i * 14.2, 58, 11)} box={[x + 10, 34 + i * 14.2, 58, 11]} gap={2.2} step={29} tone={(_, y) => 0.1 + (((y - 34) % 14.2) / 14.2) * 0.95} outline={0.8} />)}
    </g>
  );
  return (
    <>
      <Cut d={rect(98, 24, 204, 210)} box={[98, 24, 204, 210]} gap={3.1} tone={(x, y) => near(x, y, sun.x, sun.y, 250) * 1.05 - 0.1 + Math.sin(x / 24 + y / 7) * 0.07} outline={0} />
      <circle cx={sun.x + 1} cy={sun.y + 1} r="23" fill={GOLD} /><circle cx={sun.x} cy={sun.y} r="23" fill="none" stroke={INK} strokeWidth="1" />
      <path d="M150 88l7 4 7-5M166 76l5 3 6-4M256 96l6 3 6-4" fill="none" stroke={INK} strokeWidth="1.3" />
      <Cut d="M98 212Q112 202 124 206Q134 190 148 201Q160 194 172 206Q190 202 206 210Q226 204 240 208Q252 190 268 200Q284 192 302 204V236H98Z" box={[98, 188, 204, 48]} angle={-52} gap={2.5} step={3} tone={(x, y) => 0.5 + (y - 212) / 60 + Math.sin(x / 5) * 0.12} />
      <Cut d={rect(98, 232, 204, 108)} box={[98, 232, 204, 108]} gap={3.4} step={3} tone={ripples(sun.x, 232)} outline={0} />
      <Boat x={250} y={262} size={0.62} />
      <Boat x={172} y={247} size={0.36} sail={GOLD} />
      {[20, 302].map(shutter)}
      <Cut d="M8 12H392V24H8Z" box={[8, 12, 384, 12]} gap={2.4} tone={(_, y) => (y - 8) / 18} />
      <Cut d="M0 340H400V480H0Z" box={[0, 340, 400, 140]} gap={3.6} step={4} bend={u => Math.sin(u / 46) * 1.2}
        tone={(x, y) => near(x, y * 1.9, 112, 400 * 1.9, 330) * 0.85 - 0.02 + Math.max(0, 1 - near(x, y * 2.4, 292, 446 * 2.4, 120)) * 0.5} outline={0} />
      <Cut d="M0 340H400V352H0Z" box={[0, 340, 400, 12]} gap={2.2} step={20} tone={() => 0.74} />
      {sill && <><g transform="translate(112 424) scale(1.24)"><ellipse cx="6" cy="1" rx="46" ry="6" fill={INK} opacity="0.85" /><Lantern /></g>
      <g transform="translate(272 404) scale(1.12)"><OpenBook /></g></>}
    </>
  );
}

/** One small scene for each kind of novel, 200 by 240. seed moves the sun, changes the trees, and decides which way round it is. */
export function GenrePlate({ genre, seed }: { genre: string; seed: number }) {
  const sx = 62 + wobble(seed) * 84;
  const sky = (h: number, cy: number) => <Cut d={rect(0, 0, 200, h)} box={[0, 0, 200, h]} gap={3} tone={(x, y) => near(x, y, sx, cy, 190) * 1.05 - 0.14 + Math.sin(x / 19 + y / 6) * 0.06} outline={0} />;
  const sun = (cy: number, r: number, fill = GOLD) => <><circle cx={sx + 0.8} cy={cy + 0.8} r={r} fill={fill} /><circle cx={sx} cy={cy} r={r} fill="none" stroke={INK} strokeWidth="1" /></>;
  const scenes: Record<string, () => ReactNode> = {
    "love-story": () => <>{sky(140, 58)}{sun(58, 19)}
      <Cut d="M0 128Q24 112 52 122Q84 110 110 124Q150 112 200 126V146H0Z" box={[0, 108, 200, 40]} angle={-50} gap={2.4} step={3} tone={x => 0.62 + Math.sin(x / 6) * 0.12} />
      <Cut d={rect(0, 140, 200, 100)} box={[0, 140, 200, 100]} gap={3.3} step={3} tone={ripples(sx, 140)} outline={0} />
      <Boat x={72} y={184} size={0.92} /><Boat x={140} y={176} size={0.72} sail={GOLD} />
      {[6, 14, 21, 178, 187, 195].map((x, i) => <path key={x} d={`M${x} 240Q${x + 2} 214 ${x + (i % 2 ? 9 : -5)} ${196 - (i % 3) * 7}`} fill="none" stroke={INK} strokeWidth="2.200" />)}</>,
    "historical-fiction": () => <>{sky(180, 74)}{sun(74, 20)}
      <Cut d="M0 160Q40 132 78 142Q130 118 200 140V200H0Z" box={[0, 118, 200, 84]} angle={24} gap={3} tone={(_, y) => 0.24 + (y - 130) / 160} />
      <Cut d="M92 142V112H88V104H96V108H102V104H110V108H116V104H124V112H120V122H142V94H138V86H146V90H152V86H160V90H166V86H174V94H170V146Z" box={[88, 86, 86, 60]} angle={90} gap={2.4} tone={x => ((x - 88) % 32) / 32 * 0.7 + 0.18} />
      <path d="M156 86V60" stroke={INK} strokeWidth="1.4" /><path d="M156 60Q168 56 180 63Q170 66 172 72Q164 68 156 73Z" fill={RED} />
      <Cut d="M0 196Q60 158 122 172Q164 180 200 168V240H0Z" box={[0, 156, 200, 84]} angle={-20} gap={3.2} bend={u => Math.sin(u / 24) * 4} tone={(x, y) => 0.36 + (y - 176) / 110 + (x < 90 ? 0.12 : 0)} />
      <Cut d="M96 240Q104 214 128 204Q144 196 134 180L140 180Q156 196 142 208Q124 220 132 240Z" outline={0.9} />
      <Tree x={34} y={222} r={25} seed={seed} /><Tree x={176} y={214} r={16} seed={seed + 4} /></>,
  };
  // Any other novel: a road that goes on over the hills.
  const road = () => <>{sky(150, 66)}{sun(66, 20)}
    <path d="M118 44l7 4 7-5M134 34l5 3 6-4" fill="none" stroke={INK} strokeWidth="1.3" />
    <Cut d="M0 142Q36 112 78 130Q124 104 200 132V180H0Z" box={[0, 104, 200, 80]} angle={-28} gap={2.8} tone={(x, y) => 0.4 + (y - 120) / 130 + Math.sin(x / 17) * 0.08} />
    <Cut d="M0 170Q70 138 200 164V240H0Z" box={[0, 140, 200, 100]} angle={16} gap={3.3} bend={u => Math.sin(u / 30) * 3} tone={(x, y) => 0.2 + (y - 150) / 170 + (x > 140 ? 0.14 : 0)} />
    <Cut d="M58 240Q92 208 118 196Q140 184 112 172Q92 162 104 151H109Q100 162 122 170Q160 184 142 200Q122 216 128 240Z" outline={1} />
    <Cut d="M150 236V212Q150 204 158 204Q166 204 166 212V236Z" box={[150, 204, 16, 32]} angle={90} gap={2.4} tone={x => (x - 148) / 24} />
    <Tree x={38} y={206} r={27} seed={seed} /><Tree x={172} y={176} r={12} seed={seed + 3} /></>;
  const field = () => <>{sky(134, 104)}{sun(104, 24)}
    <Cut d="M0 128Q20 118 34 124Q52 114 70 124H132Q150 116 166 123Q184 117 200 126V136H0Z" box={[0, 112, 200, 26]} angle={-55} gap={2.2} step={3} tone={() => 0.7} />
    <path d={rect(0, 134, 200, 106)} fill="var(--plate-paper)" />
    {Array.from({ length: 27 }, (_, i) => { const at = (i - 13) * 25, v = 104; return <path key={i} d={`M${v + (i - 13) * 7.2} 135Q${v + at * 0.55} 176 ${v + at * 1.02 - 8} 240H${v + at * 1.02 + 7}Q${v + at * 0.55 + 5} 176 ${v + (i - 13) * 7.2 + 1} 135Z`} fill={INK} />; })}
    <path d="M0 134.500H200" stroke={INK} strokeWidth="1.200" />
    <Cut d="M126 150V124H172V150Z" box={[126, 122, 46, 30]} gap={2.4} tone={() => 0.22} /><path d="M142 150V132H153V150Z" fill={INK} />
    <Cut d="M116 128L134 102H164L183 128Q150 120 116 128Z" flat={GOLD} box={[114, 100, 70, 30]} angle={72} gap={2.6} tone={x => 0.16 + (x - 114) / 130} />
    <Tree x={44} y={168} r={30} seed={seed} /></>;
  const scene = (genre === "social-novel" ? field : scenes[genre] ?? road)();
  return wobble(seed + 9) > 0.5 ? <g transform="matrix(-1 0 0 1 200 0)">{scene}</g> : <>{scene}</>;
}
