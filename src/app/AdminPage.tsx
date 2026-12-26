import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";
import type { Answer } from "./send.ts";
import { LampOut, Shelf } from "./art/ornaments.tsx";
import { Ruled } from "./book.tsx";
import { ReaderSheet } from "./notifications.tsx";
import { Link, LoadError, Note } from "./ui.tsx";

/** The token stays in memory only, so closing or reloading the tab forgets it. */
let token = "";
const headers = () => (token ? { authorization: `Bearer ${token}` } : {}) as Record<string, string>;

export async function adminSend<T>(method: "POST" | "PUT", url: string, body: unknown): Promise<Answer<T>> {
  const r = await fetch(url, { method, headers: { ...headers(), "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (!r) return { ok: false, code: "offline", message: "We couldn't reach the server. Your text is still here. Check your connection and try again." };
  const json = await r.json().catch(() => null);
  return r.ok ? { ok: true, data: json as T } : { ok: false, code: json?.error?.code ?? "internal", message: json?.error?.message ?? "Something went wrong on our side. Please try again." };
}

/** A page for the people who run the app: loads its data, and asks for the token if the server wants one. */
export function AdminPage<T extends object>({ title, url, what, children }: { title: string; url: string; what: string; children: (data: T) => ReactNode }) {
  const [typed, setTyped] = useState("");
  const [state, setState] = useState<"loading" | "locked" | "wrong" | "missing" | "error" | T>("loading");
  const load = useCallback(async () => {
    setState("loading");
    const r = await fetch(url, { headers: headers() }).catch(() => null);
    if (r?.ok) return setState((await r.json()) as T);
    // Without the right token the server says "not found" with no explanation. With it, a missing item is explained.
    const known = r?.status === 404 && (await r.json().catch(() => null))?.error?.message !== undefined && r.headers.get("cache-control") === "no-store";
    if (r?.status === 404 && !known) { const wrong = token !== ""; token = ""; return setState(wrong ? "wrong" : "locked"); }
    setState(known ? "missing" : "error");
  }, [url]);
  useEffect(() => { void load(); }, [load]);
  return (
    <ReaderSheet>
      <h1 className="mt-4 text-3xl font-semibold">{title}</h1>
      {state === "loading" && <div className="mt-8 max-w-prose"><Ruled lines={6} label={`Loading ${what}`} /></div>}
      {state === "error" && <div className="mt-8 max-w-prose"><LoadError what={what} drawing={<LampOut />} retry={load} /></div>}
      {state === "missing" && <div className="mt-8 max-w-prose"><Note drawing={<Shelf />} title="There's nothing here to check" action={<Link to="/review" className="btn">See all texts</Link>}><p>The address may be wrong, or the text was written again.</p></Note></div>}
      {(state === "locked" || state === "wrong") && (
        <form className="mt-6 max-w-sm" onSubmit={(e: FormEvent) => { e.preventDefault(); token = typed; void load(); }}>
          <p className="mb-4">Type the admin token, or <Link to="/account" className="text-cover underline decoration-1 underline-offset-4">sign in</Link> with an admin account.</p>
          <label>Admin token<input type="password" autoComplete="off" value={typed} onChange={e => setTyped(e.target.value)} className="field mt-1" /></label>
          {state === "wrong" && <p role="alert" className="mt-4 border-l-4 border-ribbon pl-4 text-base">That token isn't right.</p>}
          <button disabled={!typed} className="btn mt-4">Open</button>
        </form>
      )}
      {typeof state === "object" && children(state)}
    </ReaderSheet>
  );
}
