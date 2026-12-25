import { NotCharged, Paused } from "../pipeline/errors.ts";
import { nextUtcMidnight } from "../pipeline/studio.ts";
import type { ImageGenerator } from "./types.ts";

const MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
export type Runner = { run(model: string, input: { multipart: { body: ReadableStream; contentType: string } }): Promise<{ image?: string }> };

/** The docs don't say which format the model sends, so look. */
const typeOf = (d: Uint8Array) => (d[0] === 0x89 && d[1] === 0x50 ? "image/png" : d[0] === 0xff && d[1] === 0xd8 ? "image/jpeg" : d[8] === 0x57 && d[9] === 0x45 ? "image/webp" : null);

/** Workers AI. On the free plan it answers with an error once the day's 10,000 neurons are gone. It never bills. */
export function flux(ai: Runner): ImageGenerator {
  return {
    async generate({ prompt, width, height, seed, references = [] }) {
      const form = new FormData();
      form.append("prompt", prompt); form.append("width", String(width)); form.append("height", String(height));
      if (seed !== undefined) form.append("seed", String(seed));
      references.forEach((r, i) => form.append(`input_image_${i}`, new Blob([r.data as Uint8Array<ArrayBuffer>], { type: r.contentType })));
      const body = new Response(form); // turns the form into bytes and names the boundary
      let image: string | undefined;
      try {
        ({ image } = await ai.run(MODEL, { multipart: { body: body.body!, contentType: body.headers.get("content-type")! } }));
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (/3036|daily free allocation/i.test(message)) throw new Paused("Daily image quota used up", nextUtcMidnight());
        if (/3040|capacity/i.test(message)) throw new NotCharged(message);
        throw e;
      }
      if (!image) throw new Error("The image model sent no picture");
      const data = Uint8Array.fromBase64(image), contentType = typeOf(data);
      if (!contentType) throw new Error("The image model sent something that isn't a picture");
      return { data, contentType };
    },
  };
}
