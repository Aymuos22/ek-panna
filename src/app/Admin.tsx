import { type FormEvent, useEffect, useState } from "react";
import type { AdminReport } from "../shared/api.ts";
import { languageName } from "../shared/languages.ts";
import { Link, LoadError } from "./ui.tsx";

/** The token stays in this page's memory only, so closing the tab forgets it. */
export function Admin() {
  const [token, setToken] = useState("");
  const [state, setState] = useState<"loading" | "locked" | "wrong" | "error" | AdminReport>("loading");
  const load = async (key: string) => {
    setState("loading");
    const r = await fetch("/api/admin/report", { headers: key ? { authorization: `Bearer ${key}` } : {} }).catch(() => null);
    setState(r?.ok ? ((await r.json()) as AdminReport) : r?.status === 404 ? (key ? "wrong" : "locked") : "error");
  };
  useEffect(() => { void load(""); }, []);
  return (
    <main className="mx-auto max-w-5xl px-5 pb-16">
      <Link to="/" className="inline-flex min-h-11 items-center py-3 text-leaf underline underline-offset-2">All books</Link>
      <h1 className="font-serif text-3xl font-semibold">Feedback and clicks</h1>
      {state === "loading" && <p role="status" className="mt-6">Loading the report…</p>}
      {state === "error" && <div className="mt-6"><LoadError what="the report" retry={() => load(token)} /></div>}
      {(state === "locked" || state === "wrong") && (
        <form className="mt-6 max-w-sm" onSubmit={(e: FormEvent) => { e.preventDefault(); void load(token); }}>
          <label>Admin token<input type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)} className="mt-1 block h-12 w-full rounded border border-rule bg-white px-3" /></label>
          {state === "wrong" && <p role="alert" className="mt-2">That token isn't right.</p>}
          <button disabled={!token} className="mt-4 min-h-12 cursor-pointer rounded bg-leaf px-6 text-white disabled:opacity-50">Open the report</button>
        </form>
      )}
      {typeof state === "object" && <Report {...state} />}
    </main>
  );
}

function Report({ rows, comments }: AdminReport) {
  if (!rows.length) return <p className="mt-6">Nothing yet. Feedback and link clicks will show up here.</p>;
  const columns = ["Book", "Language", "Feedback", "Average stars", "Want to read: yes", "Maybe", "No", "Amazon", "Flipkart", "Free text"];
  return (
    <>
      <div className="mt-6 overflow-x-auto" tabIndex={0} role="region" aria-label="Feedback and clicks by book and language">
        <table className="w-full text-left">
          <thead><tr className="border-b border-ink text-sm">{columns.map((c, i) => <th key={c} scope="col" className={`py-2 pr-5 align-bottom font-semibold ${i > 1 ? "text-right" : ""}`}>{c}</th>)}</tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.book + r.language} className="border-b border-rule">
                <th scope="row" className="py-3 pr-5 font-semibold whitespace-nowrap">{r.book}</th><td className="pr-5">{languageName(r.language)}</td>
                {[r.answers, r.stars === null ? "none" : `${r.stars.toFixed(1)} (${r.rated})`, r.yes, r.maybe, r.no, r.amazon, r.flipkart, r.free].map((v, i) => <td key={i} className="pr-5 text-right tabular-nums whitespace-nowrap">{v}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2 className="mt-10 font-serif text-2xl font-semibold">Recent comments</h2>
      {!comments.length && <p className="mt-2">No comments yet.</p>}
      <ul className="divide-y divide-rule">
        {comments.map((c, i) => (
          <li key={i} className="py-4">
            <p className="max-w-prose break-words whitespace-pre-wrap">{c.comment}</p>
            <p className="mt-1 text-sm text-muted">{c.book}, {languageName(c.language)}{c.stars ? `, ${c.stars} of 5 stars` : ""}, {new Date(c.at).toLocaleDateString()}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
