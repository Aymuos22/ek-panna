/** Simple placeholder drawings, composed from the words in the prompt. */
const person = (x: number, cloth: string, flip = false) => `<g transform="translate(${x} 300)${flip ? " scale(-1 1)" : ""}">
<path d="M-26 70Q0 52 26 70L36 176H-36Z" fill="${cloth}"/><path d="M-22 176L-16 236M20 176L16 236" stroke="#6b4530" stroke-width="13" stroke-linecap="round"/>
<path d="M22 84L58 138" stroke="#6b4530" stroke-width="12" stroke-linecap="round"/><path d="M58 70V240" stroke="#5a4326" stroke-width="6" stroke-linecap="round"/>
<circle cy="34" r="22" fill="#7a5038"/><path d="M-26 28Q-22 2 0 4Q24 2 26 28Q0 14-26 28Z" fill="#f3ead6"/></g>`;
const woman = (x: number) => `<g transform="translate(${x} 300)"><path d="M-24 62Q0 44 24 62L44 236H-44Z" fill="#a2432f"/>
<circle cy="34" r="20" fill="#7a5038"/><path d="M-25 62Q-34 6 0 6Q34 6 25 62Q24 24 0 20Q-24 24-25 62Z" fill="#8c3626"/></g>`;
const cow = (x: number, spots: boolean, body = "#f1e6d2") => `<g transform="translate(${x} 372)">
<path d="M-66 60V158M-40 64V158M38 64V158M64 60V158" stroke="${body}" stroke-width="15"/>
<path d="M-86 24Q-84-8-40-6Q-16-26 6-4L64-2Q92 4 90 46Q88 84 50 82H-54Q-88 78-86 24Z" fill="${body}"/>
<path d="M82 14L112-26L146-10L150 12L118 24Z" fill="${body}"/><path d="M112-26Q104-52 120-58M126-22Q130-46 144-46" stroke="#4a3b2a" stroke-width="6" fill="none"/>
<path d="M-84 18Q-108 60-98 112" stroke="${body}" stroke-width="6" fill="none"/><circle cx="126" cy="-8" r="3"/>
${spots ? '<g fill="#6d4a34"><ellipse cx="-44" cy="26" rx="22" ry="16"/><ellipse cx="16" cy="44" rx="26" ry="18"/><ellipse cx="60" cy="16" rx="14" ry="10"/></g>' : ""}</g>`;
const hut = `<path d="M70 318H350V500H70Z" fill="#b98d5e"/><path d="M30 328L210 196L392 328Z" fill="#8d6a35"/><path d="M180 372H246V500H180Z" fill="#4d3622"/>`;
const house = `<path d="M60 250H420V500H60Z" fill="#d9c3a0"/><path d="M40 226H440V256H40Z" fill="#8a5a3c"/><g fill="#5a3b28"><path d="M206 384H274V500H206ZM100 300H156V366H100ZM324 300H380V366H324Z"/></g>`;
const river = `<path d="M0 420Q300 392 560 424T1024 410V576H0Z" fill="#5d8794"/><path d="M80 480Q160 466 240 480M420 520Q520 504 620 520M720 462Q800 450 880 462" stroke="#8fb0b8" stroke-width="5" fill="none"/>`;
const boat = `<path d="M560 440H860Q840 506 790 510H630Q580 506 560 440Z" fill="#6a4a2d"/><path d="M640 440V510M720 440V510" stroke="#3f2b1a" stroke-width="4"/>`;
const tree = `<path d="M470 500Q492 380 478 250H520Q512 380 536 500Z" fill="#6a4a2d"/><g fill="#4f6b3a"><circle cx="410" cy="220" r="86"/><circle cx="500" cy="160" r="104"/><circle cx="592" cy="222" r="86"/></g>`;
const path = `<path d="M470 420Q520 480 300 576H720Q640 480 510 420Z" fill="#d9b98a"/>`;
const cane = Array.from({ length: 34 }, (_, i) => {
  const x = i < 17 ? i * 22 : 1024 - (i - 17) * 22, h = 230 + ((i * 37) % 60);
  return `<path d="M${x} 540V${540 - h}m0 40q34-44 50-6m-50 30q-34-40-48 0" stroke="${i % 2 ? "#5f7f3c" : "#7a9748"}" stroke-width="8" fill="none"/>`;
}).join("");

export function drawPlaceholder(prompt: string, width: number, height: number): string {
  const has = (word: string) => prompt.includes(word);
  const sun = has("sun ") || has("sun.") || has("sun,");
  const away = has("away");
  const people = [
    has("wife") && woman(has("door") ? 212 : 560),
    has("girl") && woman(has("river") ? 250 : 620), has("two girls") && woman(740), has("father") && person(500, "#efe7d5"), has("mother") && woman(860),
    has("farmer") && person(has("hut") ? (away ? 800 : 440) : has("tree") || has("cow") ? 320 : 510, "#efe7d5"),
    has("herder") && person(has("cow") ? (away ? 900 : 800) : 700, "#c9a24a", !away),
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 576" width="${width}" height="${height}">
<defs><linearGradient id="k" x2="0" y2="1"><stop stop-color="${has("night") ? "#4d5a78" : sun ? "#f0b46a" : "#b9d0cf"}"/><stop offset="1" stop-color="#f6e6c4"/></linearGradient></defs>
<path d="M0 0H1024V576H0Z" fill="url(#k)"/>${sun ? '<circle cx="760" cy="150" r="58" fill="#fff0c2"/>' : ""}
<path d="M0 400Q260 350 520 396T1024 380V576H0Z" fill="#a9b06a"/><path d="M0 470Q400 440 1024 474V576H0Z" fill="#c2a86c"/>
${has("path") ? path : ""}${has("sugarcane") ? cane : ""}${has("river") ? river : ""}${has("boat") ? boat : ""}${has("house") ? house : ""}${has("hut") ? hut : ""}${has("tree") ? tree : ""}
${has("bullocks") ? cow(740, false, "#d8cdbb") + cow(850, false) : ""}${has("spotted cow") ? cow(560, true) : ""}${people.filter(Boolean).join("")}</svg>`;
}
