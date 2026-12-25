// node --env-file=.dev.vars scripts/planner-agent.ts [--yes]
// Creates the reading-plan agent on Sarvam's Managed Agents and makes it live. Run it once. Without --yes it only shows what it would create.
import { AGENTS_API, PLANNER_AGENT, agentHeaders } from "../src/worker/providers/planner.ts";

const key = process.env.SARVAM_API_KEY;
const call = async (path: string, body?: unknown): Promise<{ id?: string }> => {
  const r = await fetch(AGENTS_API + path, { method: "POST", headers: agentHeaders(key!), body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r.json();
};
try {
  if (!process.argv.includes("--yes")) {
    console.log(JSON.stringify(PLANNER_AGENT, null, 2));
    console.log("[planner] Nothing created. Sarvam's docs give no price for agents. Add --yes to create this agent on your account.");
  } else {
    if (!key) throw new Error("SARVAM_API_KEY is not set");
    const { id } = await call("/v2/agents", PLANNER_AGENT);
    if (!id) throw new Error("Sarvam gave no agent id");
    console.log(`[planner] Created ${id}`);
    await call(`/v2/agents/${id}/versions`, { note: "First version" });
    await call(`/v2/agents/${id}/deploy`, { version: 1 });
    console.log(`[planner] It is live. Save the id as SARVAM_PLANNER_ID, try one plan, then write its highest cost in PRICES.agentRun (config.ts).`);
  }
} catch (e) {
  console.error("[planner]", (e as Error).message);
  process.exitCode = 1;
}
