// Throwaway: image proxy plus Workflow CPU-limit probes. Every route needs the token.
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { chunk } from "./chunk.ts";

type Env = { AI?: any; FILES: any; PROBE: any; SARVAM_API_KEY?: string; SPIKE_TOKEN: string };
type Probe = { kind: "tts" | "image-decode" | "image-raw" | "chunk" | "burn"; id: string; n?: number; text?: string };
const MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
const once = { retries: { limit: 0, delay: 1000 }, timeout: "2 minutes" } as const;

async function flux(env: Env, form: FormData): Promise<Response> {
  if (!env.AI) return Response.json({ image: "A".repeat(1_600_000) }); // mock, about 1.2 MB decoded
  const r = new Response(form);
  return env.AI.run(MODEL, { multipart: { body: r.body, contentType: r.headers.get("content-type") } }, { returnRawResponse: true });
}
function scene() {
  const f = new FormData();
  f.append("prompt", "2D storybook illustration, a farmer in a white dhoti walking a village path at dawn, no text");
  f.append("width", "1024"); f.append("height", "576");
  return f;
}
async function imageOf(r: Response): Promise<string> {
  const j: any = await r.json();
  const image = j.image ?? j.result?.image;
  if (!image) throw new Error("no image: " + JSON.stringify(j).slice(0, 300));
  return image;
}

export class ProbeWorkflow extends WorkflowEntrypoint<Env, Probe> {
  async run(event: WorkflowEvent<Probe>, step: WorkflowStep) {
    const { kind, id, n = 0, text = "" } = event.payload;
    const env = this.env;
    await step.do("before", async () => "ok");
    const result = await step.do(kind, once, async () => {
      if (kind === "tts") {
        const r = env.AI
          ? await fetch("https://api.sarvam.ai/text-to-speech/stream", {
              method: "POST",
              headers: { "api-subscription-key": env.SARVAM_API_KEY!, "content-type": "application/json" },
              body: JSON.stringify({ text, language_code: "hi-IN", speaker: "shubh_hi_stories_dramatic", model: "bulbul:v4-flash", output_audio_codec: "mp3" }),
            })
          : new Response("mock audio");
        if (!r.ok) throw new Error(`tts ${r.status} ${(await r.text()).slice(0, 200)}`);
        await env.FILES.put(id, r.body);
        return "streamed";
      }
      if (kind === "image-decode") {
        const bytes = Uint8Array.from(atob(await imageOf(await flux(env, scene()))), c => c.charCodeAt(0));
        await env.FILES.put(id, bytes);
        return `decoded ${bytes.length}`;
      }
      if (kind === "image-raw") {
        const r = await flux(env, scene());
        if (!r.ok) throw new Error(`flux ${r.status} ${(await r.text()).slice(0, 200)}`);
        await env.FILES.put(id, r.body);
        return "streamed raw json";
      }
      if (kind === "chunk") {
        const book: string = await env.FILES.get("book");
        return `${book.length} chars, ${chunk(book, 20_000).length} chunks`;
      }
      let x = 1;
      for (let i = 0; i < n * 1e6; i++) x = (Math.imul(x, 1103515245) + 12345) | 0;
      return `burn ${n}M ${x}`;
    });
    await step.do("after", async () => "ok");
    return result;
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (!env.SPIKE_TOKEN || req.headers.get("x-spike-token") !== env.SPIKE_TOKEN) return new Response("no", { status: 401 });
    const url = new URL(req.url), id = url.searchParams.get("id") ?? "";
    if (url.pathname === "/image" && req.method === "POST") return flux(env, await req.formData());
    if (url.pathname === "/book" && req.method === "PUT") { await env.FILES.put("book", req.body); return new Response("ok"); }
    if (url.pathname === "/start" && req.method === "POST") {
      const p: Probe = await req.json();
      await env.PROBE.create({ id: p.id, params: p });
      return new Response(p.id);
    }
    if (url.pathname === "/status") return Response.json(await (await env.PROBE.get(id)).status());
    if (url.pathname === "/file") return new Response(await env.FILES.get(id, "stream"));
    return new Response("not found", { status: 404 });
  },
};
