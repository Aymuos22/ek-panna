import { Component, type MouseEvent, type ReactNode, useCallback, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { turnBetween } from "./pages.ts";
import { turnPage } from "./turn.ts";

const place = () => (history.state as { place?: number } | null)?.place ?? 0;
export function go(path: string) {
  history.pushState({ place: place() + 1 }, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
}
export function Link({ to, className, current, children }: { to: string; className?: string; current?: boolean; children: ReactNode }) {
  const onClick = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    go(to);
  };
  return <a href={to} onClick={onClick} aria-current={current ? "page" : undefined} className={className}>{children}</a>;
}
/** Changes the address without adding a history entry. */
export function replaceQuery(params: Record<string, string>) {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  history.replaceState(history.state, "", location.pathname + (query ? `?${query}` : ""));
}
/** The address, and the page turn when it changes. The browser would scroll the old page while it is still being turned, so the places are kept here. */
export function usePath() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const scrolled = new Map<number, number>();
    let shown = location.pathname, here = place();
    const update = (e: PopStateEvent) => {
      const from = shown, steps = e.isTrusted ? place() - here : 0;
      scrolled.set(here, scrollY);
      [shown, here] = [location.pathname, place()];
      const to = shown, top = e.isTrusted ? scrolled.get(here) ?? 0 : 0;
      turnPage(turnBetween(from, to, steps), () => { flushSync(() => setPath(to)); keepAt(top); });
    };
    const browserScrolls = (yes: boolean) => () => { history.scrollRestoration = yes ? "auto" : "manual"; };
    const leaving = browserScrolls(true), back = browserScrolls(false);
    back();
    addEventListener("popstate", update);
    addEventListener("pagehide", leaving); // a reload keeps its place as usual
    addEventListener("pageshow", back);
    return () => { leaving(); removeEventListener("popstate", update); removeEventListener("pagehide", leaving); removeEventListener("pageshow", back); };
  }, []);
  return path;
}
let waiting: AbortController | null = null;
/** Scrolls there, again as the screen fills up, until the reader does something. */
function keepAt(top: number) {
  waiting?.abort();
  scrollTo({ top, behavior: "instant" });
  if (!top || scrollY >= top - 1) return;
  const stop = waiting = new AbortController();
  const watch = new ResizeObserver(() => { scrollTo({ top, behavior: "instant" }); if (scrollY >= top - 1) stop.abort(); });
  watch.observe(document.body);
  stop.signal.addEventListener("abort", () => watch.disconnect());
  for (const event of ["wheel", "touchstart", "keydown", "pointerdown"]) addEventListener(event, () => stop.abort(), { signal: stop.signal, passive: true });
  setTimeout(() => stop.abort(), 3_000);
}

/** Names the page in the browser tab and for screen readers. */
export function useTitle(title: string | null) {
  useEffect(() => { document.title = title ? `${title} · KITABE` : "KITABE"; }, [title]);
}

/** A crash in one page shows this instead of a blank screen. */
export class Crash extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="mx-auto max-w-3xl px-5 pt-16" role="alert">
        <h1 className="font-serif text-2xl font-semibold">Something went wrong on this page</h1>
        <p className="mt-2">Your stories and requests are safe.</p>
        <button onClick={() => location.reload()} className="btn mt-4">Reload the page</button>
      </main>
    );
  }
}

export type Loaded<T> = { kind: "loading" } | { kind: "missing" } | { kind: "error" } | { kind: "ready"; data: T };

/** keep: show the previous result while the next one loads. */
export function useApi<T>(url: string, { keep = false } = {}): [Loaded<T>, () => void, boolean] {
  const [state, setState] = useState<Loaded<T>>({ kind: "loading" });
  const [busy, setBusy] = useState(true);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setBusy(true);
    setState(old => (keep && old.kind === "ready" ? old : { kind: "loading" }));
    fetch(url, { signal: abort.signal })
      .then(async r => {
        if (r.status === 404) return setState({ kind: "missing" });
        if (!r.ok) throw new Error(String(r.status));
        setState({ kind: "ready", data: (await r.json()) as T });
      })
      .catch(() => { if (!abort.signal.aborted) setState({ kind: "error" }); })
      .finally(() => { if (!abort.signal.aborted) setBusy(false); });
    return () => abort.abort();
  }, [url, attempt, keep]);
  return [state, useCallback(() => setAttempt(n => n + 1), []), busy];
}

/** Nothing here, or something went wrong: say what, and what to do next. */
export function Note({ title, alert = false, children, action }: { title?: string; alert?: boolean; children: ReactNode; action?: ReactNode }) {
  return <div role={alert ? "alert" : undefined} className="border-y border-gold py-6">{title && <p className="mb-2 text-xl font-semibold">{title}</p>}<div>{children}</div>{action && <div className="mt-4">{action}</div>}</div>;
}

export function LoadError({ what, retry }: { what: string; retry: () => void }) {
  return <Note alert action={<button type="button" onClick={retry} className="btn">Try again</button>}><p>We couldn't load {what}. Check your connection and try again.</p></Note>;
}
