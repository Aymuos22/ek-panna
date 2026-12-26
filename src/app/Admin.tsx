import type { AdminReport } from "../shared/api.ts";
import { languageName } from "../shared/languages.ts";
import { EmptyBook } from "./art/ornaments.tsx";
import { AdminPage } from "./AdminPage.tsx";
import { Link, Note } from "./ui.tsx";

export function Admin() {
  return (
    <AdminPage<AdminReport> title="Feedback and clicks" url="/api/admin/report" what="the report">
      {report => <><Link to="/review" className="link mt-4">Texts to approve</Link><Report {...report} /></>}
    </AdminPage>
  );
}

function Report({ rows, comments }: AdminReport) {
  if (!rows.length) return <div className="mt-8 max-w-prose"><Note drawing={<EmptyBook />} title="Nothing yet"><p>Feedback and link clicks will show up here.</p></Note></div>;
  const columns = ["Book", "Language", "Feedback", "Average stars", "Want to read: yes", "Maybe", "No", "Amazon", "Flipkart", "Free text"];
  return (
    <>
      <div className="mt-6 overflow-x-auto" tabIndex={0} role="region" aria-label="Feedback and clicks by book and language">
        <table className="w-full text-left font-sans text-base">
          <thead><tr className="border-b border-ink text-sm">{columns.map((c, i) => <th key={c} scope="col" className={`py-2 pr-5 align-bottom font-semibold ${i > 1 ? "text-right" : ""}`}>{c}</th>)}</tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.book + r.language} className="border-b border-gold">
                <th scope="row" className="py-3 pr-5 font-semibold whitespace-nowrap">{r.book}</th><td className="pr-5">{languageName(r.language)}</td>
                {[r.answers, r.stars === null ? "none" : `${r.stars.toFixed(1)} (${r.rated})`, r.yes, r.maybe, r.no, r.amazon, r.flipkart, r.free].map((v, i) => <td key={i} className="pr-5 text-right tabular-nums whitespace-nowrap">{v}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2 className="mt-12 text-2xl font-semibold">Recent comments</h2>
      {!comments.length && <p className="mt-2">No comments yet.</p>}
      <ul className="mt-4 divide-y divide-gold">
        {comments.map((c, i) => (
          <li key={i} className="py-4">
            <p className="max-w-prose break-words whitespace-pre-wrap">{c.comment}</p>
            <p className="mt-1 font-sans text-sm text-muted">{c.book}, {languageName(c.language)}{c.stars ? `, ${c.stars} of 5 stars` : ""}, {new Date(c.at).toLocaleDateString()}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
