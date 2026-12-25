import { env } from "cloudflare:workers";
import { beforeEach, expect, it, vi } from "vitest";
import { startStory } from "../src/worker/stories.ts";
import { runSeed } from "./setup.ts";

const run = (status: string) => ({ status: async () => ({ status }), terminate: vi.fn(async () => {}) });
const withRun = (current: ReturnType<typeof run>) => {
  const create = vi.fn(async () => ({}));
  return { create, env: { ...env, STORY: { get: async () => current, create } } as unknown as Env };
};
beforeEach(async () => {
  await env.DB.batch(["jobs", "stories"].map(t => env.DB.prepare(`DELETE FROM ${t}`)));
  await runSeed();
});
const start = (e: Env, options = {}) => startStory(e, "godaan", "hi-IN", options).then(r => r.state);

it("does not start a second run while one is alive, but can take over", async () => {
  const current = run("running"), t = withRun(current);
  expect(await start(t.env)).toBe("started");
  expect(await start(t.env)).toBe("running");
  expect(await start(t.env, { takeover: true })).toBe("started");
  expect(current.terminate).toHaveBeenCalledTimes(1);
  expect(t.create).toHaveBeenCalledTimes(2);
});
it("replaces a run that says it is running but has gone quiet", async () => {
  const current = run("running"), t = withRun(current);
  await start(t.env);
  await env.DB.prepare("UPDATE stories SET run_started_at = '2020-01-01T00:00:00Z'").run();
  await env.DB.prepare("INSERT INTO jobs (id, story_id, stage, status, updated_at) VALUES ('j', 'godaan-hi-IN', 'x', 'running', '2020-01-01T00:00:00Z')").run();
  expect(await start(t.env)).toBe("started");
  expect(current.terminate).toHaveBeenCalled();
});
it("leaves a run alone while it waits for a quota reset", async () => {
  const t = withRun(run("waiting"));
  await start(t.env);
  await env.DB.prepare("UPDATE stories SET run_started_at = '2020-01-01T00:00:00Z'").run();
  await env.DB.prepare("INSERT INTO jobs (id, story_id, stage, status, resume_after, updated_at) VALUES ('j', 'godaan-hi-IN', 'x', 'paused', '2999-01-01T00:00:00Z', '2020-01-01T00:00:00Z')").run();
  expect(await start(t.env)).toBe("running");
});
it("leaves a finished story alone unless asked to rerun", async () => {
  const t = withRun(run("complete"));
  await start(t.env);
  await env.DB.prepare("UPDATE stories SET status = 'ready'").run();
  expect(await start(t.env)).toBe("ready");
  expect(await start(t.env, { rerun: true })).toBe("started");
});
