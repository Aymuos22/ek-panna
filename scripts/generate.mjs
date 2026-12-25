// node scripts/generate.mjs [book] [language] [--yes] [--rerun] [--fresh] [--takeover] [--review]
// --rerun uses saved answers and costs nothing new. --fresh has the script written again, which costs.
// Live stories stop once the text is written, for a person to approve at /review. --review makes a sample story stop too.
// Shows the estimate first. Live runs start only with --yes.
const [book = "godaan", language = "hi-IN"] = process.argv.slice(2).filter(a => !a.startsWith("--"));
const flag = f => process.argv.includes(f);
const base = process.env.APP_URL ?? "http://localhost:5173";
const headers = process.env.ADMIN_TOKEN ? { authorization: `Bearer ${process.env.ADMIN_TOKEN}` } : {};
const call = async (path, method = "GET") => {
  const r = await fetch(`${base}/api/admin/stories/${path}`, { method, headers });
  const body = await r.json();
  if (!r.ok) throw new Error(body.error?.message ?? r.status);
  return body;
};
try {
  const { providerMode, estimate } = await call(`${book}/${language}`, "POST");
  console.log(`[story] ${book} ${language}, ${providerMode} mode. ${providerMode === "mock" ? "Costs nothing. A live run would cost" : "Estimated cost"} up to ₹${estimate.inr} and ${estimate.neurons} neurons.`);
  if (providerMode !== "mock" && !flag("--yes")) {
    console.log("[story] Nothing started. Add --yes to spend this.");
  } else {
    const { id, state } = await call(`${book}/${language}?confirm=yes${flag("--rerun") ? "&rerun=yes" : ""}${flag("--fresh") ? "&fresh=yes" : ""}${flag("--takeover") ? "&takeover=yes" : ""}${flag("--review") ? "&review=yes" : ""}`, "POST");
    let seen = 0, p;
    for (;;) {
      p = await call(id);
      const done = p.jobs.filter(j => j.status === "done").length;
      const paused = p.jobs.find(j => j.status === "paused");
      if (state !== "ready" && done !== seen) console.log(`[story] ${(seen = done)} units done, last: ${p.jobs.findLast(j => j.status === "done")?.stage}`);
      if (paused) { console.log(`[story] Paused: ${paused.error}. Resumes ${paused.resumeAfter ?? "when you raise the limit"}.`); break; }
      if (p.review === "waiting") break;
      if (p.status !== "generating" && p.status !== "pending") break; // pending: the original is being made first
      await new Promise(r => setTimeout(r, 700));
    }
    if (p.review === "waiting") console.log(`[story] The text is written. Check and approve it at ${base}/review/${id}. Nothing is drawn or recorded before that.`);
    console.log(`[story] ${p.review === "waiting" ? "waiting for approval" : p.status}. ${p.spend.calls} provider calls recorded so far for this story.`);
    if (p.status === "failed") { console.log(p.jobs.filter(j => j.status === "failed")); process.exitCode = 1; }
  }
} catch (e) {
  console.error("[story]", e.message);
  process.exitCode = 1;
}
