import { type RefObject, useEffect, useId, useRef, useState } from "react";
import type { Narrator, Spot } from "../shared/api.ts";
import { useInView } from "./useInView.ts";

/** The narrator: an approved drawing from a portrait if there is one, else Premchand's sketch, else a plain figure. */
export function Author({ name, narrator, level, label }: { name: string; narrator: Narrator | null; level: RefObject<number>; label: string }) {
  const [broken, setBroken] = useState(false);
  return narrator && !broken ? <Drawn onBroken={() => setBroken(true)} narrator={narrator} level={level} label={label} /> : <Plain name={name} level={level} label={label} />;
}

/** Calls draw on every frame with the loudness, and how much the speaker has been talking lately. */
function useVoice(figure: RefObject<Element | null>, level: RefObject<number>, draw: (loud: number, energy: number, now: number) => void) {
  const latest = useRef(draw), seen = useInView(figure);
  latest.current = draw;
  useEffect(() => {
    if (!seen) return;
    let frame = 0, energy = 0;
    const tick = (now: number) => {
      energy += ((level.current > 0.02 ? 1 : 0) - energy) * 0.03;
      latest.current(level.current, energy, now);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [level, seen]);
}
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const sway = (loud: number, energy: number, now: number) => (Math.sin(now / 900) * 2.4 + Math.sin(now / 370) * 0.9) * energy + loud * 0.4;

/** The approved drawing. Only the mouth and the eyes of the other two frames show through, with soft edges. */
function Drawn({ narrator: { closed, open, blink, mouth, eyes }, level, label, onBroken }: { narrator: Narrator; onBroken: () => void; level: RefObject<number>; label: string }) {
  const id = useId(), lips = useRef<SVGGElement>(null), head = useRef<SVGGElement>(null), figure = useRef<SVGSVGElement>(null);
  useVoice(figure, level, (loud, energy, now) => {
    lips.current?.setAttribute("opacity", String(Math.min(1, loud * 2.2)));
    if (!still()) head.current?.setAttribute("transform", `rotate(${sway(loud, energy, now) * 0.6} 50 100)`);
  });
  const picture = (key: string) => <image href={`/api/files/${key}`} width="100" height="100" preserveAspectRatio="xMidYMid slice" onError={onBroken} />;
  const patch = (name: string, [x, y, rx, ry]: Spot) => <mask id={`${id}${name}`}><ellipse cx={x} cy={y} rx={rx} ry={ry} fill={`url(#${id}soft)`} /></mask>;
  return (
    <svg ref={figure} viewBox="0 0 100 100" role="img" aria-label={label} className="block w-full bg-[#f4ead5]">
      <defs>
        <radialGradient id={`${id}soft`}><stop offset="0.7" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
        {patch("mouth", mouth)}{patch("eyes", eyes)}
      </defs>
      <g ref={head}>
        <g transform="translate(-3 -3) scale(1.06)">
          {picture(closed)}
          <g ref={lips} opacity="0"><g mask={`url(#${id}mouth)`}>{picture(open)}</g></g>
          <g className="lids"><g mask={`url(#${id}eyes)`}>{picture(blink)}</g></g>
        </g>
      </g>
    </svg>
  );
}

/** Drawn by hand in code. The mouth and head follow the loudness of the audio. */
function Plain({ name, level, label }: { name: string; level: RefObject<number>; label: string }) {
  const own = name === "Premchand";
  const mouth = useRef<SVGEllipseElement>(null), head = useRef<SVGGElement>(null), figure = useRef<SVGSVGElement>(null);
  useVoice(figure, level, (loud, energy, now) => {
    mouth.current?.setAttribute("ry", String(1.2 + loud * 7));
    mouth.current?.setAttribute("rx", String(11 - loud * 2.5));
    if (!still()) head.current?.setAttribute("transform", `rotate(${sway(loud, energy, now)} 100 150) translate(0 ${Math.sin(now / 1300) * 1.2 - loud * 1.5})`);
  });

  return (
    <svg ref={figure} viewBox="0 0 200 220" role="img" aria-label={label} className="block w-full">
      <path d="M0 0H200V220H0Z" fill="#dfd6bf" />
      <path d="M18 220Q22 168 78 158H122Q178 168 182 220Z" fill="#f7f1e2" stroke="#4a3b2a" strokeWidth="2.5" />
      <path d="M100 166V220" stroke="#4a3b2a" strokeWidth="2" />
      <g ref={head} stroke="#4a3b2a" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">
        <path d="M82 138V164Q100 178 118 164V138Z" fill="#a87350" />
        <path d="M52 100Q42 96 44 112Q48 124 57 118ZM148 100Q158 96 156 112Q152 124 143 118Z" fill="#b57f5a" />
        <path d="M55 74H145Q150 128 126 146Q100 162 74 146Q50 128 55 74Z" fill="#b9845f" />
        <path d="M66 92Q76 85 88 91M112 91Q124 85 134 92" fill="none" strokeWidth="5" />
        <g className="blink">
          <ellipse cx="78" cy="102" rx="8" ry="5" fill="#fffaf0" strokeWidth="1.8" /><circle cx="78" cy="102" r="3.2" fill="#2b2118" stroke="none" />
          <ellipse cx="122" cy="102" rx="8" ry="5" fill="#fffaf0" strokeWidth="1.8" /><circle cx="122" cy="102" r="3.2" fill="#2b2118" stroke="none" />
        </g>
        <path d="M100 100L94 121Q100 126 107 121" fill="none" />
        <ellipse ref={mouth} cx="100" cy="140" rx="11" ry="1.2" fill="#5c2a22" strokeWidth="1.8" />
        {own && <path d="M72 135Q82 123 100 127Q118 123 128 135Q114 135 100 132Q86 135 72 135Z" fill="#2b2118" />}
        {own
          ? <><path d="M50 78Q54 34 66 30Q100 20 134 30Q146 34 150 78Q100 62 50 78Z" fill="#8d8067" /><path d="M50 78Q100 62 150 78" fill="none" /></>
          : <path d="M53 96Q46 34 100 30Q154 34 147 96Q142 70 122 62Q92 74 66 66Q56 76 53 96Z" fill="#3a2f28" />}
      </g>
    </svg>
  );
}
