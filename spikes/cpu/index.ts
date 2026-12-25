// Runs the site's own Workflow with the whole of Godaan. Wikisource and Sarvam are played by saved pages and stand-in
// answers of realistic size, so nothing leaves Cloudflare and nothing is spent. Pictures are real (free neurons).
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep, env } from "cloudflare:workers";
export { StoryWorkflow } from "../../src/worker/workflow.ts";

const assets = (path: string) => (env as unknown as { ASSETS: { fetch(u: string): Promise<Response> } }).ASSETS.fetch(`https://assets.local/${path}`);
const between = (s: string, a: string, b: string) => { const i = s.indexOf(a) + a.length; return s.slice(i, s.indexOf(b, i)); };

function reply(task: string | undefined, prompt: string): unknown {
  if (task === "extract") {
    const words = between(prompt, "<passage>\n", "\n</passage>").split(" "), gap = Math.floor(words.length / 5);
    return {
      events: [0, 1, 2, 3, 4].map(i => ({ text: words.slice(i * gap, i * gap + 25).join(" "), quote: words.slice(i * gap + 2, i * gap + 12).join(" ") })),
      characters: ["होरी", "धनिया", "गोबर", "झुनिया", "भोला", "दातादीन"].map(name => ({ name, role: "गाँव का एक किसान और परिवार का सदस्य" })),
    };
  }
  if (task === "bible") {
    const { events } = JSON.parse(prompt.slice(prompt.indexOf("{\"events\""))) as { events: { id: string }[] };
    return { summary: "होरी की कहानी। ".repeat(80), tone: "warm", setting: "a village in northern India", characters: Array.from({ length: 25 }, (_, i) => ({ name: `पात्र ${i}`, role: "किसान" })), eventIds: events.filter((_, i) => i % 5 === 0).map(e => e.id) };
  }
  if (task === "plan") {
    const { events } = JSON.parse(prompt.slice(prompt.indexOf("{\"summary\""))) as { events: { id: string }[] }, gap = Math.floor(events.length / 12);
    return { title: "गोदान", moments: Array.from({ length: 12 }, (_, i) => ({ eventId: events[i * gap]!.id, title: "होरी की सुबह", visual: "A thin elderly farmer in a white dhoti walks along a village path at dawn beside green fields" })) };
  }
  if (task === "cards") {
    const told = JSON.parse(prompt.slice(prompt.lastIndexOf("\n\n") + 2)) as { id: string; quote: string }[];
    return { cards: told.slice(0, 5).map(t => ({ question: "होरी गाय क्यों चाहता है?", answer: "शायद सम्मान के लिए।", reasoning: "कहानी में वह बार-बार यही सोचता है।", quote: t.quote, eventIds: [t.id] })) };
  }
  if (task === "cardcheck") return { problems: [] };
  const passage = between(prompt, "<passage>\n", "\n</passage>").replace(/["“”‘’']/g, "");
  return prompt.includes("Write a teaser") ? [0, 1, 2].map(i => passage.slice(i * 500, i * 500 + 450).replace(/\n/g, " ")).join("\n\n") : passage.slice(0, 1_100);
}

/** Control: is the limit enforced on this account? Each step burns more CPU than the last. */
export class Burn extends WorkflowEntrypoint<unknown, { millions: number[] }> {
  override async run(event: WorkflowEvent<{ millions: number[] }>, step: WorkflowStep) {
    const out: string[] = [];
    for (const n of event.payload.millions) {
      try {
        await step.do(`burn ${n}M`, { retries: { limit: 0, delay: 1000 } }, async () => { let x = 1; for (let i = 0; i < n * 1e6; i++) x = (Math.imul(x, 1103515245) + 12345) | 0; return x; });
        out.push(`${n}M ok`);
      } catch (e) { out.push(`${n}M stopped: ${(e as Error).message}`); }
    }
    return out;
  }
}

const outside = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input instanceof Request ? input.url : input));
  if (url.host === "hi.wikisource.org") {
    const digits = /[०-९]+$/.exec(url.searchParams.get("page")!)![0].replace(/./g, d => String(d.charCodeAt(0) - 0x966));
    return assets(`pages/${digits}.json`);
  }
  if (url.host === "api.sarvam.ai") {
    if (url.pathname.startsWith("/text-to-speech")) return assets("voice.mp3");
    const b = JSON.parse(init!.body as string), answer = reply(b.response_format?.json_schema.name, b.messages[1].content);
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: typeof answer === "string" ? answer : JSON.stringify(answer) } }], usage: { prompt_tokens: 3_000, completion_tokens: 600 } });
  }
  return outside(input as RequestInfo, init);
}) as typeof fetch;

export default { fetch: () => new Response("not found", { status: 404 }) };
