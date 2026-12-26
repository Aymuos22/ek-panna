import type { Flashcard, TalkCall } from "../shared/api.ts";

export type Line = { who: "ai" | "you"; text: string };
export type CallState = "connecting" | "listening" | "speaking" | "ended" | "failed";
export type Call = { mute(on: boolean): void; end(): void };
type Watch = { onState(state: CallState): void; onLine(line: Line): void };

/** A call with a Sarvam Voice Agent, through Sarvam's own client, @sarvam/voice-agents-sdk. Loaded only when someone starts a call. */
export async function liveCall({ id, line }: TalkCall & { line: NonNullable<TalkCall["line"]> }, language: string, about: Record<string, string>, { onState, onLine }: Watch): Promise<Call> {
  const { ConversationAgent, BrowserAudioInterface, InteractionType } = await import("./vendor/sarvam-voice-agents-sdk/browser.js");
  let over = false, last: CallState = "connecting";
  const agent = new ConversationAgent({
    // The client asks this address where to connect. Our server has already asked, with the key, so the answer is right here. What the client adds comes after the #.
    apiKey: "", baseUrl: `data:application/json,${encodeURIComponent(JSON.stringify({ url: line.url, reference_id: line.reference }))}#`,
    config: {
      org_id: "-", workspace_id: "-", app_id: "-", user_identifier: id, user_identifier_type: "custom", interaction_type: InteractionType.CALL,
      input_sample_rate: 16_000, output_sample_rate: 16_000, agent_variables: about,
      initial_language_name: language as never, // the same names as ours
    },
    audioInterface: new BrowserAudioInterface(),
    transcriptCallback: async ({ role, content }) => { if (!over && content.trim()) onLine({ who: (role as string) === "user" ? "you" : "ai", text: content.trim() }); },
    stateCallback: async state => {
      if (over) return;
      if (state === "listening" || state === "speaking") onState(last = state);
      else if (state === "error") finish("failed");
      else if (state === "idle" && last !== "connecting") setTimeout(finish, 4_000); // the goodbye may still be playing
    },
  });
  /** Also lets go of the microphone, which the client keeps when the agent hangs up. */
  function finish(as: "ended" | "failed" = "ended") {
    if (over) return;
    over = true;
    onState(as);
    void agent.stop().catch(() => {});
  }
  try {
    await agent.start();
    if (!(await agent.waitForConnect(15))) finish("failed");
    else void agent.waitForDisconnect().then(() => finish());
  } catch { finish("failed"); }
  return { mute: on => { if (on) agent.mute(); else agent.unmute(); }, end: () => finish() };
}

/** Acts out a short conversation from the story's own cards. No sound and no network. */
export function sampleCall(cards: Flashcard[], { onState, onLine }: Watch): Call {
  const lines = cards.slice(0, 2).flatMap((c): Line[] => [{ who: "ai", text: c.question }, { who: "you", text: c.answer }, { who: "ai", text: c.reasoning }]);
  let at = 0;
  const step = () => {
    const line = lines[at++];
    if (!line) { clearInterval(timer); return onState("ended"); }
    onState(line.who === "ai" ? "speaking" : "listening");
    onLine(line);
  };
  const timer = setInterval(step, 1_500);
  return { mute() {}, end() { clearInterval(timer); onState("ended"); } };
}
