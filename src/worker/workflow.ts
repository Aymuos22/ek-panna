import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { LIMITS } from "./config.ts";
import { Fatal, HandOver, Paused } from "./pipeline/errors.ts";
import { type RunUnit, unit } from "./pipeline/jobs.ts";
import { makeStory } from "./pipeline/story.ts";
import { translateStory } from "./pipeline/translate.ts";
import { notifyRequesters, pushWaiting } from "./notify.ts";
import { handOver, pipelineDeps, releaseWaiting, storyContext, waitForApproval } from "./stories.ts";

const RETRY = { retries: { limit: 4, delay: "10 seconds", backoff: "exponential" }, timeout: "5 minutes" } as const;

/** Thin wrapper: each unit is one step with its own 10 ms CPU allowance. All state that matters is in D1. */
export class StoryWorkflow extends WorkflowEntrypoint<Env, { storyId: string }> {
  override async run(event: WorkflowEvent<{ storyId: string }>, step: WorkflowStep) {
    const { storyId } = event.payload;
    let made = 0; // units this run has worked on, not counting saved ones
    const run: RunUnit = async <T>(stage: string, work: () => Promise<T>): Promise<T> => {
      if (made >= LIMITS.unitsPerRun) throw new HandOver();
      for (let pause = 0; ; pause++) {
        const json = await step.do(pause ? `${stage} (after pause ${pause})` : stage, RETRY, async () => {
          try {
            let worked = false;
            const value = await unit(this.env.DB, storyId, stage, () => { worked = true; return work(); });
            return JSON.stringify({ value, worked });
          } catch (e) {
            if (e instanceof Paused) return JSON.stringify({ paused: e.message, resumeAt: e.resumeAt });
            if (e instanceof Fatal) throw new NonRetryableError(e.message);
            throw e;
          }
        });
        const result = JSON.parse(json) as { value: T; worked: boolean } | { paused: string; resumeAt: string | null };
        if (!("paused" in result)) { if (result.worked) made++; return result.value; }
        if (!result.resumeAt) throw new NonRetryableError(result.paused);
        await step.sleepUntil(`${stage} pause ${pause + 1}`, new Date(result.resumeAt));
      }
    };
    const story = await step.do("load", () => storyContext(this.env, storyId));
    const isOriginal = story.language === story.original;
    const release = (ok: boolean) => step.do(ok ? "start waiting translations" : "stop waiting translations", RETRY, () => releaseWaiting(this.env, story.bookId, story.original, ok));
    /** Everyone who asked hears about it, in the app first and then on their phones. */
    const tell = async () => {
      await step.do("notify", RETRY, () => notifyRequesters(this.env, storyId));
      for (let i = 1; await step.do(`push ${i}`, RETRY, () => pushWaiting(this.env, storyId)); i++);
    };
    try {
      const made = await (isOriginal ? makeStory : translateStory)(story, { ...pipelineDeps(this.env, storyId), run });
      if (!made) return void (await step.do("wait for approval", RETRY, async () => { await waitForApproval(this.env, storyId, event.instanceId); }));
    } catch (e) {
      if (e instanceof HandOver) return void (await step.do("hand over", RETRY, () => handOver(this.env, storyId, event.instanceId)));
      await step.do("mark failed", async () => {
        await this.env.DB.prepare("UPDATE stories SET status = 'failed' WHERE id = ? AND run_id = ?").bind(storyId, event.instanceId).run();
      });
      await tell();
      if (isOriginal) await release(false);
      throw e;
    }
    if (isOriginal) await release(true);
    await tell();
  }
}
