// node scripts/chat.mjs <book:id | author:id | profile:id> ... [--yes] [--again=1]
// book: and author: index a text, so that answers can be looked up in it. profile: drafts how an author speaks and thinks, for a person to approve at /review.
// Do an author's texts before the profile. Shows the cost first; on the live version nothing starts without --yes. Doing it again pays nothing; --again=1 writes a new draft.
const things = process.argv.slice(2).filter(a => !a.startsWith("--")), yes = process.argv.includes("--yes"), again = process.argv.find(a => a.startsWith("--again="))?.slice(8) ?? "0";
const base = process.env.APP_URL ?? "http://localhost:5173", headers = process.env.ADMIN_TOKEN ? { authorization: `Bearer ${process.env.ADMIN_TOKEN}` } : {};
const PROFILE_INR = 2; // at most, for the three questions a draft takes
const wait = ms => new Promise(done => setTimeout(done, ms));
const call = async (path, method = "GET") => {
  for (let i = 0; ; i++) {
    const r = await fetch(`${base}/api/admin/${path}`, { method, headers }), json = await r.json();
    if (r.ok) return json;
    if (i === 3 || (r.status < 500 && r.status !== 429)) throw new Error(`${path}: ${json.error?.message ?? r.status}`);
    await wait(15_000 * (i + 1));
  }
};
try {
  if (!things.length || things.some(t => !/^(book|author|profile):[a-z0-9-]+$/.test(t))) throw new Error("Name what to set up, like book:godaan author:premchand profile:premchand");
  let sum = 0, free = true;
  const states = new Map();
  for (const t of things) {
    const s = t.startsWith("profile:") ? { inr: PROFILE_INR } : await call(`chat/${t}`);
    states.set(t, s); sum += s.ready ? 0 : s.inr; free &&= s.providerMode === "mock";
    console.log(`[chat] ${t}: ${s.ready ? `ready, ${s.passages} passages` : `${s.parts ? `${s.parts - s.have.length} of ${s.parts} parts to do, ` : ""}at most ₹${s.inr.toFixed(2)}`}`);
  }
  console.log(`[chat] Together at most ₹${sum.toFixed(2)}.`);
  if (!yes && !free) console.log("[chat] Nothing started. Add --yes to spend this.");
  else for (const t of things) {
    const s = states.get(t);
    if (t.startsWith("profile:")) {
      const id = t.slice(8), r = await call(`profiles/${id}/write?confirm=yes&again=${encodeURIComponent(again)}`, "POST");
      console.log(`[chat] ${t}: ${r.items} lines, ${r.dropped} thrown away. Check and approve them at ${base}/review/author/${id}`);
    } else if (!s.ready) {
      for (let i = 1; i <= s.parts; i++) if (!s.have.includes(i)) { await call(`chat/${t}/${i}?confirm=yes`, "POST"); if (t.startsWith("book:") && s.providerMode !== "mock") await wait(4_000); } // Wikisource turns away anyone faster
      console.log(`[chat] ${t}: ${(await call(`chat/${t}/finish`, "POST")).passages} passages`);
    }
  }
} catch (e) {
  console.error("[chat]", e.message);
  process.exitCode = 1;
}
