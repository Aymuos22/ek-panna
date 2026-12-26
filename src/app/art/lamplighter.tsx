import type { RefObject } from "react";

/** Someone kneels by a brass oil lamp and lights it with a taper, or puts it out with a snuffer. The movement is in index.css (.lighter). wick: where the light starts and ends. */
export const LampLighter = ({ wick, out }: { wick: RefObject<SVGGElement | null>; out: boolean }) => (
  <svg viewBox="0 0 480 380" className="lighter-scene" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <defs>
      <radialGradient id="lighter-glow"><stop offset="0" stopColor="#ffd98a" stopOpacity="0.75" /><stop offset="0.35" stopColor="#e9a94e" stopOpacity="0.28" /><stop offset="1" stopColor="#e9a94e" stopOpacity="0" /></radialGradient>
      <linearGradient id="lighter-brass"><stop offset="0" stopColor="#e2b765" /><stop offset="0.45" stopColor="#b07f35" /><stop offset="1" stopColor="#5c3d18" /></linearGradient>
    </defs>
    <circle className="lighter-glow" cx="352" cy="136" r="230" fill="url(#lighter-glow)" />
    <ellipse cx="240" cy="352" rx="214" ry="13" fill="#000" opacity="0.4" />

    {/* The lamp: foot, stem, bowl */}
    <g fill="url(#lighter-brass)" stroke="#1c120a" strokeWidth="2">
      <path d="M306 352Q308 338 334 332L340 320H364L370 332Q396 338 398 352Z" />
      <path d="M346 320L348 262Q338 256 348 249L349 208Q340 202 349 196L350 178H354L355 196Q364 202 355 208L356 249Q366 256 356 262L358 320Z" />
      <path d="M302 154Q322 150 352 150T402 154Q396 180 352 180T302 154Z" />
      <path d="M312 163Q352 170 392 163M316 344H388" fill="none" strokeWidth="1.2" />
    </g>
    <path d="M352 152V142" stroke="#f1e2bf" strokeWidth="3" />

    {/* The person, in the dark */}
    <g stroke="#120b07" strokeWidth="2">
      <path d="M74 352Q58 330 84 306Q102 288 128 282L196 288Q250 294 262 322Q268 344 256 352Z" fill="#6d2129" />
      <path d="M124 296Q108 236 124 194Q134 168 162 162L186 166Q206 180 204 214Q202 262 206 296Q164 312 124 296Z" fill="#7d2730" />
      <path d="M160 168L162 142L184 146L186 170Q172 178 160 168Z" fill="#7b4c30" />
      <path d="M150 106Q152 82 176 82Q198 82 202 102L203 112L211 125L204 129L205 137Q204 148 190 149Q174 150 164 142Q150 130 150 106Z" fill="#8a5737" />
      <path d="M203 104Q198 74 170 76Q144 80 146 110Q148 132 162 142Q172 134 170 118Q184 112 188 98Q194 104 203 104Z" fill="#1d1410" />
      <circle cx="140" cy="124" r="16" fill="#1d1410" />
      <path d="M192 111Q196 114 200 112M198 140Q202 140 205 137" fill="none" strokeWidth="1.8" />
    </g>
    <path d="M190 104Q195 101 200 104" fill="none" stroke="#1d1410" strokeWidth="2" />
    <circle cx="171" cy="131" r="2.600" fill="#d9a94f" />
    <circle cx="202" cy="106" r="1.800" fill="#b3303b" />
    {/* The folds and the gold border of the cloth */}
    <path d="M152 170Q136 226 150 298M170 176Q160 236 172 300M98 312Q150 300 238 316M88 330Q150 316 254 334" fill="none" stroke="#3f1016" strokeWidth="1.600" />
    <path d="M186 168Q160 218 122 262M260 324Q266 342 256 351H74" fill="none" stroke="#c0913f" strokeWidth="4" />

    {/* What the lamp lights up once it burns */}
    <g className="lighter-lit" fill="none" strokeWidth="3">
      <path d="M203 113L211 125L204 129L205 137Q204 146 194 149" stroke="#ffd9a0" />
      <path d="M190 170Q206 184 204 214Q202 262 206 290M212 291Q250 296 261 320" stroke="#f0935c" />
      <path d="M302 154Q322 150 352 150T402 154" stroke="#fff0c0" strokeWidth="2.500" />
    </g>

    <g ref={wick} className="lighter-flame"><path d="M352 148Q334 134 352 98Q370 134 352 148Z" fill="#ffb53f" /><path d="M352 146Q343 136 352 116Q361 136 352 146Z" fill="#fff4cf" /></g>
    {out && <path className="lighter-smoke" pathLength="1" d="M352 140C342 122 364 112 353 92S362 64 350 44S358 20 351 4" fill="none" stroke="#cbbfa9" strokeWidth="2.500" />}

    {/* The arm with the taper or the snuffer turns at the shoulder */}
    <g className="lighter-arm">
      {out ? <><path d="M246 187L342 108Q350 101 352 108" fill="none" stroke="#b07f35" strokeWidth="3.500" /><path d="M352 104L372 146Q352 152 332 146Z" fill="url(#lighter-brass)" stroke="#1c120a" strokeWidth="2" /></>
      : <><path d="M246 186L336 148" stroke="#e9dcc0" strokeWidth="3.500" />
      <g className="lighter-taper"><path d="M337 149Q329 142 338 126Q346 141 337 149Z" fill="#ffc65c" /><path d="M337 148Q334 143 338 136Q341 143 337 148Z" fill="#fff4cf" /></g></>}
      <path d="M170 186Q196 214 218 208L250 192Q258 192 262 184Q258 176 248 179L216 190Q204 186 192 172Z" fill="#8a5737" stroke="#120b07" strokeWidth="2" />
      <path d="M160 178Q172 162 192 170Q206 184 214 190L210 211Q184 212 164 196Z" fill="#a8763a" stroke="#120b07" strokeWidth="2" />
      <path d="M213 190L209 211" stroke="#e0b45e" strokeWidth="3" /><path d="M238 182L242 196M233 184L237 198" stroke="#e0b45e" strokeWidth="2.200" />
    </g>
  </svg>
);
