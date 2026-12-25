// Portrait -> 2D character -> the same character in 3 scenes, through the spike Worker.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LIVE, OUT, cache, ledger, secret } from "./lib.ts";
const base = process.env.WORKER_URL ?? "http://localhost:8799";
const token = LIVE ? secret("SPIKE_TOKEN") : "mock";
const read = (f: string) => readFileSync(join(import.meta.dirname, "input", f));
const STYLE = "flat 2D animated storybook illustration, clean ink outlines, warm muted colours, no text, no watermark";

async function draw(name: string, prompt: string, refs: Buffer[], width: number, height: number, seed: number) {
  const img = await cache.get("flux", [prompt, refs.map(r => r.toString("base64")), width, height, seed], async () => {
    ledger.reserve("flux " + name, "neurons", 104.2 + refs.length * 5.7);
    const form = new FormData();
    form.append("prompt", prompt); form.append("width", String(width)); form.append("height", String(height)); form.append("seed", String(seed));
    refs.forEach((r, i) => form.append(`input_image_${i}`, new Blob([new Uint8Array(r)], { type: "image/jpeg" }), `${i}.jpg`));
    const r = await fetch(base + "/image", { method: "POST", headers: { "x-spike-token": token }, body: form, signal: AbortSignal.timeout(120_000) });
    const j: any = await r.json().catch(() => ({}));
    const b64 = j.image ?? j.result?.image;
    if (!r.ok || !b64) throw new Error(`${name} ${r.status} ${JSON.stringify(j).slice(0, 300)}`);
    return Buffer.from(b64, "base64");
  });
  const ext = img[0] === 0x89 ? "png" : "jpg";
  writeFileSync(join(OUT, `${name}.${ext}`), img);
  console.log(name, ext, img.length);
  return img;
}

const seed = Number(process.env.SEED ?? 7);
// 480 px output so the character sheet can itself be a reference (must be under 512x512).
const sheet = await draw("character", `Redraw the man in image 0 and image 1 as a ${STYLE}. Keep his likeness: cap, thick moustache, lean face, deep-set eyes, plain white kurta. Waist-up, facing the viewer, mouth closed, plain cream background, one person only.`, [read("premchand-face.jpg"), read("premchand-body.jpg")], 480, 480, seed);
const same = "The man from image 0, same face, moustache, cap and white kurta,";
await Promise.all([
  draw("scene-1-desk", `${same} sits writing with a pen at a wooden desk beside an oil lamp at night. ${STYLE}`, [sheet], 1024, 576, seed),
  draw("scene-2-village", `${same} stands on a village path at dawn telling a story, a cream-coloured cow and mud houses behind him. ${STYLE}`, [sheet], 1024, 576, seed),
  draw("scene-3-banyan", `${same} sits under a banyan tree, gesturing with one hand as he speaks. ${STYLE}`, [sheet], 1024, 576, seed),
]);
console.log(`neurons estimated so far ${ledger.total("neurons").toFixed(0)} of cap ${ledger.caps.neurons}`);
