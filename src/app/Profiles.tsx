import { useState } from "react";
import type { Profile, ProfileItem, ProfileList } from "../shared/api.ts";
import { AdminPage, adminSend } from "./AdminPage.tsx";
import { Link, useApi } from "./ui.tsx";

/** Below the texts to approve: how each author speaks and thinks. */
export function ProfileLinks() {
  const [state] = useApi<ProfileList>("/api/admin/profiles");
  if (state.kind !== "ready" || !state.data.profiles.length) return state.kind === "error" ? <p role="alert" className="mt-10">We couldn't load the author profiles. Please reload the page.</p> : null;
  return (
    <section aria-labelledby="profiles" className="mt-12 max-w-3xl">
      <h2 id="profiles" className="text-xl font-semibold">Authors to talk to</h2>
      <p className="mt-1">Readers can talk to an author only after you have approved the profile.</p>
      <ul className="mt-4 divide-y divide-gold border-y border-gold">
        {state.data.profiles.map(p => (
          <li key={p.authorId} className="flex flex-wrap items-center justify-between gap-x-6 py-3">
            <span className="text-xl font-semibold">{p.author}</span>
            <Link to={`/review/author/${p.authorId}`} className={p.state === "approved" ? "link text-muted" : "link"}>{p.state === "approved" ? "Approved" : "Check the profile"}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ProfilePage({ id }: { id: string }) {
  return <AdminPage<Profile> title="Check an author's profile" url={`/api/admin/profiles/${encodeURIComponent(id)}`} what="the profile">{p => <Check first={p} />}</AdminPage>;
}

const KIND: Record<ProfileItem["kind"], string> = { voice: "How they sound", theme: "What they write about", value: "What matters to them", view: "What they think" };
function Check({ first }: { first: Profile }) {
  const [profile, setProfile] = useState(first), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const approved = profile.state === "approved";
  const change = async (what: { remove: number } | { approve: boolean }) => {
    setBusy(true); setProblem("");
    const r = await adminSend<Profile>("PUT", `/api/admin/profiles/${encodeURIComponent(profile.authorId)}`, { version: profile.version, ...what });
    setBusy(false);
    if (r.ok) setProfile(r.data); else setProblem(r.message);
  };
  return (
    <div className="mt-8 max-w-3xl">
      <h2 className="text-2xl font-semibold">{profile.author}</h2>
      <p className="mt-2 max-w-prose">The AI plays the author by these lines. Take out every line that is wrong, unfair or not really the author's own view. Each one shows the words it was taken from.</p>
      <ol className="mt-6 divide-y divide-gold border-y border-gold">
        {profile.items.map((x, i) => (
          <li key={x.text} className="py-4">
            <p className="font-sans text-sm text-muted">{KIND[x.kind]}</p>
            <p className="text-lg">{x.text}</p>
            <blockquote className="mt-1 border-l-2 border-gold pl-4 font-native">{x.quote}</blockquote>
            <div className="flex flex-wrap items-center gap-x-6"><a href={x.url} target="_blank" rel="noreferrer" className="link">{x.place}</a>{!approved && <button type="button" disabled={busy} onClick={() => void change({ remove: i })} className="link">Take out<span className="sr-only">: {x.text}</span></button>}</div>
          </li>
        ))}
      </ol>
      {problem && <p role="alert" className="mt-4">{problem}</p>}
      <p role="status" className="mt-6">{approved ? "Approved. Readers can talk to this author where a book is ready for it." : `${profile.items.length} lines. Not approved yet.`}</p>
      <button type="button" disabled={busy} aria-busy={busy} onClick={() => void change({ approve: !approved })} className={`${approved ? "btn-quiet" : "btn"} mt-3`}>{approved ? "Take this author offline" : "Approve this author"}</button>
    </div>
  );
}
