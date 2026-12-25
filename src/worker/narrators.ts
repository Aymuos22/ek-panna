import type { Narrator } from "../shared/api.ts";
import { PRICES } from "./config.ts";
import { Fatal } from "./pipeline/errors.ts";
import { createStudio } from "./pipeline/studio.ts";
import { createProviders } from "./providers/index.ts";
import type { Media } from "./providers/types.ts";
import { R2FileStore } from "./storage.ts";

/** Portraits in public/portraits, each under 512 by 512. Their sources are in catalog/books.ts. */
const PORTRAITS: Record<string, { files: number; looks: string }> = {
  premchand: { files: 2, looks: "a lean man with a cap, a thick moustache, deep-set eyes and a plain white kurta" },
  "sarat-chandra": { files: 1, looks: "a man with thick swept-back white hair, clean-shaven, with a white shawl over his shoulders" },
  "jane-austen": { files: 1, looks: "a woman with dark curls under a white lace cap and a plain high-waisted Regency dress" },
};
const STYLE = "flat 2D animated storybook illustration, clean ink outlines, warm muted colours, plain cream background, one person only, no text";
export const FRAMES = ["closed", "open", "blink"] as const;
export type Frame = (typeof FRAMES)[number];
const CHANGE = { open: "Only the mouth changes: it is open in the middle of speaking.", blink: "Only the eyes change: both eyelids are closed." };
const SIZE = 480; // so the first frame can itself be a reference

/** The first frame is drawn from the portrait. The others change only the mouth or the eyes of that frame. */
export async function drawFrame(env: Env, author: string, frame: Frame, seed: number, closed?: string) {
  const portrait = PORTRAITS[author];
  if (!portrait) throw new Fatal(`No public-domain portrait is stored for "${author}"`);
  const files = new R2FileStore(env.FILES);
  const references: (Media & { id: string })[] = [];
  if (frame === "closed") {
    for (let i = 0; i < portrait.files; i++) {
      const r = await env.ASSETS.fetch(`https://assets.local/portraits/${author}-${i}.jpg`);
      if (!r.ok || !r.headers.get("content-type")?.startsWith("image/")) throw new Fatal(`The portrait ${author}-${i}.jpg is missing`);
      references.push({ id: `${author}-${i}`, data: new Uint8Array(await r.arrayBuffer()), contentType: "image/jpeg" });
    }
  } else {
    const file = closed && /^media\/[0-9a-f]{64}$/.test(closed) ? await files.get(closed) : null;
    if (!file) throw new Fatal("Draw the first frame before this one");
    references.push({ id: closed!, data: new Uint8Array(await new Response(file.body).arrayBuffer()), contentType: file.contentType });
  }
  const prompt = frame === "closed"
    ? `Redraw the person in the reference photo as a ${STYLE}. Keep the likeness: ${portrait.looks}. Head and shoulders, centred, facing the viewer, mouth closed, eyes open.`
    : `The same drawing as image 0, with the same person, pose, framing, colours and lines. ${CHANGE[frame]} ${STYLE}`;
  const studio = createStudio({ db: env.DB, files, providers: createProviders(env), mode: env.PROVIDER_MODE ?? "mock", storyId: null });
  return (await studio.image({ prompt, width: SIZE, height: SIZE, seed, references })).key;
}
export const frameCost = (author: string, frame: Frame) => PRICES.neuronsPerImage + PRICES.neuronsPerReference * (frame === "closed" ? PORTRAITS[author]?.files ?? 0 : 1);

const key = (v: unknown): v is string => typeof v === "string" && /^media\/[0-9a-f]{64}$/.test(v);
const spot = (v: unknown): v is [number, number, number, number] => Array.isArray(v) && v.length === 4 && v.every(n => typeof n === "number" && n > 0 && n < 100);
/** Used only after a person has looked at the frames and marked the mouth and the eyes. null goes back to the plain drawing. */
export async function useNarrator(db: D1Database, author: string, body: unknown) {
  const n = body as Narrator | null;
  if (n !== null && !(key(n?.closed) && key(n.open) && key(n.blink) && spot(n.mouth) && spot(n.eyes))) throw new Fatal("Give three frames, and the mouth and eyes as x,y,width,height in percent");
  const saved = await db.prepare("UPDATE authors SET narrator = ? WHERE id = ? RETURNING id")
    .bind(n && JSON.stringify({ closed: n.closed, open: n.open, blink: n.blink, mouth: n.mouth, eyes: n.eyes }), author).first();
  if (!saved) throw new Fatal(`No author "${author}"`);
}
