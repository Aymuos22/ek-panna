// Draws an author as an animated character from a public-domain portrait. A person must approve it before anyone sees it.
//   node scripts/narrator.mjs premchand                 shows the cost
//   node scripts/narrator.mjs premchand --yes [--seed 7] draws three frames into out/narrators
//   node scripts/narrator.mjs premchand --use --mouth 50,62,9,5 --eyes 50,45,22,6
//     uses them. Each spot is centre x, centre y, half width, half height, in percent of the picture.
//   node scripts/narrator.mjs premchand --remove        goes back to the plain drawing
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const [author] = process.argv.slice(2), flag = f => process.argv.includes(f), value = f => process.argv[process.argv.indexOf(f) + 1];
const base = process.env.APP_URL ?? "http://localhost:5173", folder = "out/narrators", saved = `${folder}/${author}.json`;
const headers = { "content-type": "application/json", ...(process.env.ADMIN_TOKEN && { authorization: `Bearer ${process.env.ADMIN_TOKEN}` }) };
const call = async (path, method, body) => {
  const r = await fetch(`${base}/api/admin/narrators/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (r.status === 204) return null;
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message ?? r.status);
  return j;
};
const spot = text => text.split(",").map(Number);
try {
  if (!author || author.startsWith("--")) throw new Error("Name an author, for example: premchand");
  if (flag("--remove")) { await call(author, "PUT", null); console.log("Back to the plain drawing."); }
  else if (flag("--use")) {
    await call(author, "PUT", { ...JSON.parse(readFileSync(saved, "utf8")), mouth: spot(value("--mouth")), eyes: spot(value("--eyes")) });
    console.log(`${author} is now drawn from the portrait.`);
  } else {
    const costs = await Promise.all(["closed", "open", "blink"].map(f => call(`${author}/${f}`, "POST")));
    console.log(`${costs[0].providerMode} mode, about ${Math.round(costs.reduce((n, c) => n + c.neurons, 0))} of the day's 10,000 free neurons.`);
    if (!flag("--yes")) console.log("Nothing drawn. Add --yes to draw.");
    else {
      mkdirSync(folder, { recursive: true });
      const keys = {}, seed = flag("--seed") ? Number(value("--seed")) : 7;
      for (const frame of ["closed", "open", "blink"]) {
        const { key } = await call(`${author}/${frame}?confirm=yes&seed=${seed}${keys.closed ? `&closed=${keys.closed}` : ""}`, "POST");
        keys[frame] = key;
        const r = await fetch(`${base}/api/files/${key}`), ext = r.headers.get("content-type").split("/")[1].split("+")[0];
        writeFileSync(`${folder}/${author}-${frame}.${ext}`, Buffer.from(await r.arrayBuffer()));
        console.log(`${folder}/${author}-${frame}.${ext}`);
      }
      writeFileSync(saved, JSON.stringify(keys));
      console.log("Look at all three. Then run this with --use, --mouth and --eyes, or try another --seed.");
    }
  }
} catch (e) { console.error(e.message); process.exitCode = 1; }
