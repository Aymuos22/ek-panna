import { useEffect, useState } from "react";
import type { BookRequest, Notification, RequestStatus } from "../shared/api.ts";
import { languageName } from "../shared/languages.ts";
import { NotifyMe, refreshNews } from "./notifications.tsx";
import { Link, LoadError, useApi } from "./ui.tsx";

const STATUS: Record<RequestStatus, string> = {
  queued: "Queued", checking: "Checking the text", writing: "Writing", illustrating: "Illustrating", narrating: "Narrating", delayed: "Delayed", ready: "Ready", failed: "Stopped",
};
const EVERY_MS = 5_000;
const time = (iso: string) => new Date(iso).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });

export function Requests() {
  const [state, retry] = useApi<{ requests: BookRequest[] }>("/api/requests", { keep: true });
  const [news, setNews] = useState<Notification[]>([]);
  const requests = state.kind === "ready" ? state.data.requests : [];
  const working = requests.some(r => r.status !== "ready" && r.status !== "failed");
  const done = requests.length - requests.filter(r => r.status !== "ready" && r.status !== "failed").length;
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => { if (!document.hidden) retry(); }, EVERY_MS);
    return () => clearInterval(timer);
  }, [working, retry]);
  // Everything new is on the screen now, so it counts as read. It stays listed until the page is left.
  useEffect(() => {
    void (async () => {
      const r = await fetch("/api/notifications").catch(() => null);
      if (!r?.ok) return;
      const fresh = ((await r.json()) as { items: Notification[] }).items.filter(i => !i.read);
      if (!fresh.length) return;
      setNews(old => [...fresh, ...old.filter(o => !fresh.some(f => f.id === o.id))]);
      await fetch("/api/notifications/read", { method: "PUT" }).catch(() => null);
      refreshNews();
    })();
  }, [done]);

  return (
    <main className="mx-auto max-w-3xl px-5 pb-16">
      <Link to="/" className="inline-flex min-h-11 items-center py-3 text-leaf underline underline-offset-2">All books</Link>
      <h1 className="font-serif text-3xl font-semibold">My requests</h1>
      {news.length > 0 && (
        <ul aria-label="New" className="mt-4 space-y-2">
          {news.map(n => (
            <li key={n.id} className="flex flex-wrap items-center justify-between gap-x-4 rounded bg-leaf px-4 py-2 text-white">
              <span>{n.message}</span>
              {n.ready && <Link to={`/listen/${n.bookId}/${n.language}`} className="inline-flex min-h-11 items-center underline underline-offset-2">Play it</Link>}
            </li>
          ))}
        </ul>
      )}
      {state.kind === "loading" && <div role="status" className="mt-6 space-y-4 motion-safe:animate-pulse"><span className="sr-only">Loading your requests</span><div className="h-16 rounded bg-rule" /><div className="h-16 rounded bg-rule" /></div>}
      {(state.kind === "error" || state.kind === "missing") && <div className="mt-6"><LoadError what="your requests" retry={retry} /></div>}
      {state.kind === "ready" && requests.length === 0 && <p className="mt-4">You haven't asked for a story on this device yet.</p>}
      <ul className="mt-4 divide-y divide-rule">{requests.map(r => <Item key={r.id} request={r} />)}</ul>
      {working && <NotifyMe />}
      <Link to="/request" className="mt-6 inline-flex min-h-12 items-center rounded border border-leaf px-5 text-leaf">Request a book</Link>
    </main>
  );
}

function Item({ request: { title, author, bookId, language, status, percent, resumesAt, reason } }: { request: BookRequest }) {
  const to = `/listen/${bookId}/${language}`, link = "inline-flex min-h-11 shrink-0 items-center text-leaf underline underline-offset-2";
  return (
    <li className="py-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-serif text-xl font-semibold">{title}</p>
          <p className="text-muted">{author}, in {languageName(language)}</p>
        </div>
        {status === "ready" ? <Link to={to} className={link}>Listen</Link> : status === "failed" ? <Link to={to} className={link}>Try again</Link> : <Link to={to} className={link}>Progress</Link>}
      </div>
      <p className="mt-1">
        {STATUS[status]}{percent !== null && status !== "delayed" && <span className="tabular-nums text-muted"> · {percent}%</span>}
        {status === "delayed" && resumesAt && `: today's limit is used up. Work continues ${time(resumesAt)}.`}
        {status === "failed" && reason && `: ${reason}`}
      </p>
      {percent !== null && <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-rule"><div className="h-full origin-left bg-leaf" style={{ transform: `scaleX(${percent / 100})` }} /></div>}
    </li>
  );
}
