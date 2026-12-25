import { type ReactNode, useEffect, useState } from "react";
import type { Notification } from "../shared/api.ts";
import { useAccount } from "./account.ts";
import { getConfig, send } from "./send.ts";
import { Lamp, Person, Sheet } from "./book.tsx";
import { Link } from "./ui.tsx";

type News = { unread: number; items: Notification[] };
const ASKED = "ek-panna-asked", CHANGED = "ek-panna-news", EVERY_MS = 60_000;
/** Only someone who has asked for a story can get news, so nobody else's phone asks for it. */
export const hasAsked = () => { try { return localStorage.getItem(ASKED) === "1"; } catch { return false; } };
export function rememberAsked() {
  try { localStorage.setItem(ASKED, "1"); } catch { /* private browsing: the bell stays hidden */ }
  refreshNews();
}
export function forgetAsked() { try { localStorage.removeItem(ASKED); } catch { /* nothing was stored */ } }
export const refreshNews = () => { dispatchEvent(new Event(CHANGED)); };

function useNews(): News | null {
  const [news, setNews] = useState<News | null>(null);
  useEffect(() => {
    let over = false;
    const ask = async () => {
      if (!hasAsked() || document.hidden) return;
      const r = await fetch("/api/notifications").catch(() => null);
      if (r?.ok && !over) setNews((await r.json()) as News);
    };
    void ask();
    const timer = setInterval(ask, EVERY_MS);
    addEventListener(CHANGED, ask);
    document.addEventListener("visibilitychange", ask);
    return () => { over = true; clearInterval(timer); removeEventListener(CHANGED, ask); document.removeEventListener("visibilitychange", ask); };
  }, []);
  return news;
}

/** News about requests once there can be some, and the way to requests, account and day or night colours. */
export function useReaderNav(path: string) {
  const all = useNews(), [state] = useAccount();
  const canSignIn = typeof state === "object" && (state.signIn !== null || state.password), signedIn = typeof state === "object" && state.account !== null;
  // An account may have requests from another device.
  useEffect(() => { if (signedIn && !hasAsked()) rememberAsked(); }, [signedIn]);
  const opened = all?.items.find(i => !i.read && i.ready && path.startsWith(`/listen/${i.bookId}/${i.language}`));
  useEffect(() => {
    if (opened) void send("PUT", "/api/notifications/read", { bookId: opened.bookId, language: opened.language }).then(refreshNews);
  }, [opened?.id]);
  // While a story plays, nobody needs an invitation to sign in.
  const account = signedIn || (canSignIn && !path.startsWith("/listen/"));
  const unread = all?.unread ?? 0, newest = all?.items.find(i => !i.read);
  return {
    unread,
    news: newest && <Link to={newest.ready ? `/listen/${newest.bookId}/${newest.language}` : "/requests"} className="link leading-snug">{newest.message}</Link>,
    links: (
      <>
        {all && <Link to="/requests" current={path === "/requests"} className={`link ${/^\/(requests?)?$/.test(path) ? "max-lg:hidden" : ""}`}>My requests{unread > 0 && <span className="ml-1 font-semibold text-ribbon">({unread}<span className="sr-only"> new</span>)</span>}</Link>}
        {account && <Link to="/account" current={path === "/account"} className="link min-w-11 justify-center gap-1.5 sm:min-w-0"><Person filled={signedIn} /><span className="max-sm:sr-only">{signedIn ? "Account" : "Sign in"}</span></Link>}
        <Lamp />
      </>
    ),
  };
}

/** One wide page with the usual running header and news. */
export function ReaderSheet({ children }: { children: ReactNode }) {
  const { news, links } = useReaderNav(location.pathname);
  return <main><Sheet head={<><Link to="/" className="link">Contents</Link><div className="flex shrink-0 gap-2 sm:gap-6">{links}</div></>}><p role="status">{news}</p>{children}</Sheet></main>;
}

const bytes = (text: string) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0));
const isIPhone = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
type State = "hidden" | "offer" | "home-screen" | "busy" | "on" | "denied" | "failed";

/** Offered only after a request, so the browser's question makes sense when it appears. */
export function NotifyMe() {
  const [state, setState] = useState<State>("hidden");
  useEffect(() => {
    void (async () => {
      const { pushKey } = await getConfig();
      if (!pushKey) return;
      if (!("PushManager" in window) || !("serviceWorker" in navigator) || !("Notification" in window)) return setState(isIPhone() ? "home-screen" : "hidden");
      if (window.Notification.permission === "denied") return setState("denied");
      const on = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
      setState(on && window.Notification.permission === "granted" ? "on" : "offer");
    })().catch(() => {});
  }, []);
  const turnOn = async () => {
    setState("busy");
    try {
      const permission = await window.Notification.requestPermission(); // must come first: iPhones allow it only right after a tap
      if (permission !== "granted") return setState(permission === "denied" ? "denied" : "offer");
      const { pushKey } = await getConfig();
      await navigator.serviceWorker.register("/sw.js");
      const { pushManager } = await navigator.serviceWorker.ready;
      const subscribe = () => pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(pushKey!) });
      // A subscription made with an older key cannot be reused.
      const subscription = await subscribe().catch(async () => { await (await pushManager.getSubscription())?.unsubscribe(); return subscribe(); });
      setState((await send("POST", "/api/push", subscription.toJSON())).ok ? "on" : "failed");
    } catch { setState("failed"); }
  };
  if (state === "hidden") return null;
  if (state === "on") return <p className="mt-4 text-muted">Notifications are on for this device.</p>;
  if (state === "denied") return <p className="mt-4 text-muted">Notifications are blocked in your browser settings. You'll still see the news here.</p>;
  if (state === "home-screen") return <p className="mt-4 text-muted">To get a notification on an iPhone or iPad, tap Share, then Add to Home Screen, and open KITABE from there.</p>;
  return (
    <div className="mt-4">
      <button onClick={turnOn} disabled={state === "busy"} className="btn-quiet">Notify me on this device</button>
      {state === "failed" && <p role="alert" className="mt-2">We couldn't turn notifications on. You'll still see the news here.</p>}
    </div>
  );
}
