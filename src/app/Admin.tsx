import type { AdminReport } from "../shared/api.ts";
import { languageName } from "../shared/languages.ts";
import { AdminPage } from "./AdminPage.tsx";
import { Link } from "./ui.tsx";

export function Admin() {
  return (
    <AdminPage<AdminReport> title="Feedback and clicks" url="/api/admin/report" what="the report">
      {report => <><Link to="/review" className="mt-4 inline-flex min-h-11 items-center text-leaf underline underline-offset-2">Texts to approve</Link><Report {...report} /></>}
    </AdminPage>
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
