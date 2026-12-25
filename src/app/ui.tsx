import { type MouseEvent, type ReactNode, useCallback, useEffect, useState } from "react";

export function go(path: string) {
  history.pushState(null, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
  scrollTo(0, 0);
}
export function Link({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  const onClick = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    go(to);
  };
  return <a href={to} onClick={onClick} className={className}>{children}</a>;
}
export function usePath() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const update = () => setPath(location.pathname);
    addEventListener("popstate", update);
    return () => removeEventListener("popstate", update);
  }, []);
  return path;
}

export type Loaded<T> = { kind: "loading" } | { kind: "missing" } | { kind: "error" } | { kind: "ready"; data: T };

export function useApi<T>(url: string): [Loaded<T>, () => void] {
  const [state, setState] = useState<Loaded<T>>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setState({ kind: "loading" });
    fetch(url, { signal: abort.signal })
      .then(async r => {
        if (r.status === 404) return setState({ kind: "missing" });
        if (!r.ok) throw new Error(String(r.status));
        setState({ kind: "ready", data: (await r.json()) as T });
      })
      .catch(() => { if (!abort.signal.aborted) setState({ kind: "error" }); });
    return () => abort.abort();
  }, [url, attempt]);
  return [state, useCallback(() => setAttempt(n => n + 1), [])];
}

export function LoadError({ what, retry }: { what: string; retry: () => void }) {
  return (
    <div role="alert">
      <p>We couldn't load {what}. Check your connection and try again.</p>
      <button onClick={retry} className="mt-4 min-h-11 cursor-pointer rounded bg-leaf px-5 text-white">Try again</button>
    </div>
  );
}
