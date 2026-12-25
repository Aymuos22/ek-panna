// node --env-file=.dev.vars scripts/planner-agent.ts [--update <id>] [--yes]
// Creates the reading-plan agent on Sarvam's Managed Agents and makes it live. Run it once. --update changes the instructions and settings of one that exists. Without --yes it only shows what it would create.
import { AGENTS_API, PLANNER_AGENT, agentHeaders } from "../src/worker/providers/planner.ts";

const at = process.argv.indexOf("--update"), existing = at > 0 ? process.argv[at + 1] : undefined;
const key = process.env.SARVAM_API_KEY;
const call = async (path: string, body?: unknown, method = "POST"): Promise<{ id?: string }> => {
  const r = await fetch(AGENTS_API + path, { method, headers: agentHeaders(key!), body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r.json().catch(() => ({}));
};
try {
  if (!process.argv.includes("--yes")) {
    console.log(JSON.stringify(PLANNER_AGENT, null, 2));
    console.log("[planner] Nothing changed. Sarvam's docs give no price for agents. Add --yes to save it to your account.");
  } else {
    if (!key) throw new Error("SARVAM_API_KEY is not set");
    if (at > 0 && (!existing || existing.startsWith("-"))) throw new Error("--update needs the agent's id");
    if (existing) {
      await call(`/v1/agents/${existing}/instructions`, { data: PLANNER_AGENT.instructions }, "PUT");
      await call(`/v1/agents/${existing}/settings`, PLANNER_AGENT.settings, "PATCH");
    }
    const id = existing ?? (await call("/v2/agents", PLANNER_AGENT)).id;
    if (!id) throw new Error("Sarvam gave no agent id");
    console.log(`[planner] ${existing ? "Updated" : "Created"} ${id}`);
    await call(`/v2/agents/${id}/versions`, { note: existing ? "New instructions" : "First version" });
    await call(`/v2/agents/${id}/deploy`, {});
    console.log(`[planner] It is live. Save the id as SARVAM_PLANNER_ID, try one plan, then write its highest cost in PRICES.agentRun (config.ts).`);
  }
} catch (e) {
  console.error("[planner]", (e as Error).message);
  process.exitCode = 1;
}
