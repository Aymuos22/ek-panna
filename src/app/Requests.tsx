import { useEffect, useState } from "react";
import type { BookRequest, Notification, RequestStatus } from "../shared/api.ts";
import { languageName } from "../shared/languages.ts";
import { CardDrawer, LampOut } from "./art/ornaments.tsx";
import { Book, CONTENTS, InkLine, Page, Ruled, Slip, Stamp } from "./book.tsx";
import { NotifyMe, refreshNews, useReaderNav } from "./notifications.tsx";
import { RequestTabs } from "./RequestBook.tsx";
import { Link, LoadError, Note, useApi } from "./ui.tsx";

const STATUS: Record<RequestStatus, string> = {
  queued: "Queued", checking: "Checking the text", writing: "Writing", illustrating: "Illustrating", narrating: "Narrating", delayed: "Delayed", ready: "Ready", failed: "Stopped",
};
const EVERY_MS = 5_000;
const time = (iso: string) => new Date(iso).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });

export function Requests() {
  const [state, retry] = useApi<{ requests: BookRequest[] }>("/api/requests", { keep: true });
  const [news, setNews] = useState<Notification[]>([]);
  const [past, setPast] = useState<Notification[]>([]);
  const { links, unread } = useReaderNav("/requests");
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
      const { items } = (await r.json()) as { items: Notification[] };
      setPast(items);
      const fresh = items.filter(i => !i.read);
      if (!fresh.length) return;
      setNews(old => [...fresh, ...old.filter(o => !fresh.some(f => f.id === o.id))]);
      await fetch("/api/notifications/read", { method: "PUT" }).catch(() => null);
      refreshNews();
    })();
  }, [done]);

  // Newest first, so this is the last time it finished. An older request may have no date.
  const ended = (r: BookRequest) => past.find(n => n.bookId === r.bookId && n.language === r.language && n.ready === (r.status === "ready"))?.at;
  return (
    <main className="pb-16 lg:pb-0">
      <Book before={CONTENTS}>
        <Page folio="Requests" head={<><Link to="/" className="link">Contents</Link><div className="flex shrink-0 gap-2 sm:gap-6 lg:hidden">{links}</div></>}>
          <div>
            <h1 className="mt-4 text-3xl font-semibold lg:mt-10">My requests</h1>
            <p className="mt-4 text-muted">Every story you've asked for, newest first.</p>
            {news.length > 0 && (
              <ul aria-label="New" className="mt-6 divide-y divide-gold border-y border-gold">
                {news.map(n => (
                  <li key={n.id} className="relative flex flex-wrap items-center justify-between gap-x-4 py-2 pl-4">
                    <span aria-hidden className="ribbon absolute top-4 left-0" />
                    <span className="min-w-0 py-1 text-base wrap-anywhere">{n.message}</span>
                    {n.ready && <Link to={`/listen/${n.bookId}/${n.language}`} className="link">Play it</Link>}
                  </li>
                ))}
              </ul>
            )}
            {working && <NotifyMe />}
            {requests.length > 0 && <Link to="/request" className="btn-quiet mt-6 max-lg:hidden">Request a book</Link>}
            <div className={`drawing-alone mt-12 max-lg:hidden ${requests.length ? "low:hidden" : ""}`}><CardDrawer /></div>
          </div>
        </Page>
        <Page folio="Slips" quietHead head={<div className="ml-auto flex gap-6">{links}</div>}>
          <div className="lg:mt-2">
            {state.kind === "loading" && <Slip><Ruled label="Loading your requests" /></Slip>}
            {(state.kind === "error" || state.kind === "missing") && <LoadError what="your requests" drawing={<LampOut />} retry={retry} />}
            {state.kind === "ready" && requests.length === 0 && <Note drawing={<div className="contents lg:hidden"><CardDrawer /></div>} title="You haven't asked for a story yet" action={<Link to="/request" className="btn">Request a book</Link>}><p>When you do, its slip is kept here and shows how far along it is.</p></Note>}
            {requests.length > 0 && <ul className="space-y-6">{requests.map(r => <li key={r.id}><RequestSlip request={r} ended={ended(r)} /></li>)}</ul>}
          </div>
        </Page>
      </Book>
      <RequestTabs at="/requests" unread={unread} />
    </main>
  );
}

function RequestSlip({ request: { title, author, bookId, language, status, percent, resumesAt, reason, at }, ended }: { request: BookRequest; ended?: string }) {
  const over = status === "ready" || status === "failed", name = languageName(language);
  return (
    <Slip end={name}>
      <h2 className="text-xl font-semibold wrap-anywhere">{title}<span className="sr-only"> in {name}</span></h2>
      <p className="text-base text-muted">{author}</p>
      <div className="mt-4 flex flex-wrap items-start gap-4">
        <Stamp tone="muted" at={at}>Requested</Stamp>
        {over && <Stamp tone={status === "ready" ? "cover" : "ribbon"} at={ended}>{STATUS[status]}</Stamp>}
      </div>
      {!over && <p className="mt-4 flex justify-between gap-4 text-base"><span>{STATUS[status]}</span>{percent !== null && <span className="tabular-nums text-muted">{percent}%</span>}</p>}
      {!over && percent !== null && <div className="mt-2"><InkLine percent={percent} label={`Progress of ${title} in ${name}`} /></div>}
      {status === "delayed" && resumesAt && <p className="mt-4 text-base">Today's limit is used up. Work continues {time(resumesAt)}.</p>}
      {status === "failed" && reason && <p className="mt-4 text-base">{reason}</p>}
      <Link to={`/listen/${bookId}/${language}`} className={status === "ready" ? "btn mt-4" : "link mt-2"}>{status === "ready" ? "Listen" : status === "failed" ? "Try again" : "See the progress"}<span className="sr-only">: {title} in {name}</span></Link>
    </Slip>
  );
}
