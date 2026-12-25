// node scripts/trailer.mjs [book] [language] [--clips=0:0-2,2:1-1] [--yes] [--again] [--publish]
// A clip is scene:first-last, sentences of the teaser counted from 0. Shows the cost first; a live dub starts only with --yes.
// A finished trailer is not public until --publish, so read its text and listen to it before that.
const [book = "godaan", language = "hi-IN"] = process.argv.slice(2).filter(a => !a.startsWith("--")), flag = f => process.argv.includes(f);
const clips = process.argv.find(a => a.startsWith("--clips="))?.slice(8).split(",").map(c => { const [scene, from, to] = c.split(/[:-]/).map(Number); return { scene, from, to: to ?? from }; });
const base = process.env.APP_URL ?? "http://localhost:5173", headers = { "content-type": "application/json", ...(process.env.ADMIN_TOKEN && { authorization: `Bearer ${process.env.ADMIN_TOKEN}` }) };
const call = async (method, path = "", body) => {
  const r = await fetch(`${base}/api/admin/trailers/${book}/${language}${path}`, { method, headers, body: body && JSON.stringify(body) }), json = await r.json();
  if (!r.ok) throw new Error(json.error?.message ?? r.status);
  return json;
};
try {
  if (flag("--publish")) { await call("POST", "/publish", {}); console.log(`[trailer] Public at ${base}/trailer/${book}/${language}`); }
  else {
    let s = await call("POST", "", { clips });
    console.log(`[trailer] ${book} ${language}, ${s.providerMode} mode, ${s.seconds} seconds, now "${s.state}". A new one costs at most ₹${s.inr.toFixed(2)}.`);
    if (s.providerMode === "mock" || flag("--yes")) {
      s = await call("POST", "", { clips, confirm: true, again: flag("--again") });
      for (let i = 0; s.state === "making" && i < 20; i++) { await new Promise(r => setTimeout(r, 4_000)); s = await call("GET"); }
      console.log(`[trailer] ${s.state}${s.state === "making" ? ". Run this again to look." : ""}${s.audio ? `, ${s.seconds} seconds: ${base}/api/files/${s.audio}` : ""}`);
      for (const p of s.problems) console.log("  Problem:", p);
    }
    for (const x of s.subtitles) console.log(`  ${(x.startMs / 1000).toFixed(1)}  ${x.text}`);
  }
} catch (e) { console.error("[trailer]", e.message); process.exitCode = 1; }
