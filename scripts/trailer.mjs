// node scripts/trailer.mjs [book] [language] [--clips=0:0-2,2:1-1] [--yes] [--again] [--publish]
// A clip is scene:first-last, sentences of the teaser counted from 0. Shows the cost first; a live dub starts only with --yes.
// A finished trailer is not public until --publish, so read its text and listen to it before that.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [book = "godaan", language = "hi-IN"] = process.argv.slice(2).filter(a => !a.startsWith("--")), flag = f => process.argv.includes(f);
const clips = process.argv.find(a => a.startsWith("--clips="))?.slice(8).split(",").map(c => { const [scene, from, to] = c.split(/[:-]/).map(Number); return { scene, from, to: to ?? from }; });
const base = process.env.APP_URL ?? "http://localhost:5173", headers = { "content-type": "application/json", ...(process.env.ADMIN_TOKEN && { authorization: `Bearer ${process.env.ADMIN_TOKEN}` }) };
const call = async (method, path = "", body) => {
  const r = await fetch(`${base}/api/admin/trailers/${book}/${language}${path}`, { method, headers, body: body && JSON.stringify(body) }), json = await r.json();
  if (!r.ok) throw new Error(json.error?.message ?? r.status);
  return json;
};
/** Sarvam's WAV as an M4A thirty times smaller, made by ffmpeg or by macOS itself. */
const shrink = async () => {
  const s = await call("GET");
  const r = s.audio && await fetch(`${base}/api/files/${s.audio}`);
  if (!r?.ok || s.state !== "check" || r.headers.get("content-type") !== "audio/wav" || s.providerMode === "mock") return;
  const dir = mkdtempSync(join(tmpdir(), "trailer-")), from = join(dir, "in.wav"), to = join(dir, "out.m4a");
  try {
    writeFileSync(from, Buffer.from(await r.arrayBuffer()));
    const mono = join(dir, "mono.wav"); // macOS can't go from 24-bit stereo to AAC in one step
    const tools = [[["ffmpeg", "-v", "error", "-i", from, "-ac", "1", "-b:a", "80k", to]], [["afconvert", "-f", "WAVE", "-d", "LEI16@44100", "-c", "1", from, mono], ["afconvert", "-f", "m4af", "-d", "aac", "-b", "80000", mono, to]]];
    if (!tools.some(steps => { try { for (const [tool, ...args] of steps) execFileSync(tool, args, { stdio: "ignore" }); return true; } catch { return false; } })) throw new Error("Install ffmpeg first: the recording is too big for phones");
    const body = readFileSync(to), sent = await fetch(`${base}/api/admin/trailers/${book}/${language}/audio`, { method: "PUT", headers: { ...headers, "content-type": "audio/mp4" }, body });
    if (!sent.ok) throw new Error((await sent.json()).error?.message ?? sent.status);
    console.log(`[trailer] Made the recording smaller: ${Math.round(body.length / 1000)} KB`);
  } finally { rmSync(dir, { recursive: true }); }
};
try {
  if (flag("--publish")) { await shrink(); await call("POST", "/publish", {}); console.log(`[trailer] Public at ${base}/trailer/${book}/${language}`); }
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
