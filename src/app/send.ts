import type { ApiError, Config } from "../shared/api.ts";

export type Answer<T> = { ok: true; data: T } | { ok: false; code: string; message: string };
const OFFLINE = { ok: false, code: "offline", message: "We couldn't reach the server. Check your connection and try again." } as const;

let config: Promise<Config> | null = null;
export const getConfig = () => (config ??= fetch("/api/config").then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Config>; }).catch(e => { config = null; throw e; }));

async function once<T>(method: string, url: string, body?: unknown): Promise<Answer<T>> {
  // A recording is too big for keepalive, which lets small messages finish while the page closes.
  const what = body instanceof Blob ? { headers: { "content-type": body.type }, body } : { keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) };
  const r = await fetch(url, { method, ...what }).catch(() => null);
  if (!r) return OFFLINE;
  if (r.ok) return { ok: true, data: (r.status === 204 ? null : await r.json()) as T };
  const failed = ((await r.json().catch(() => null)) as ApiError | null)?.error;
  return { ok: false, code: failed?.code ?? "internal", message: failed?.message ?? "Something went wrong on our side. Please try again." };
}

/** Sends something to the server. If the server wants a bot check first, runs it and sends again.
 * quiet: give up rather than show the visitor a check. */
export async function send<T = null>(method: "POST" | "PUT" | "DELETE", url: string, body?: unknown, { quiet = false } = {}): Promise<Answer<T>> {
  const first = await once<T>(method, url, body);
  if (first.ok || first.code !== "check_needed") return first;
  const passed = await check(quiet);
  return passed.ok ? once<T>(method, url, body) : passed;
}

type Turnstile = { render(at: HTMLElement, options: Record<string, unknown>): string; remove(id: string): void };
declare global { interface Window { turnstile?: Turnstile } }
const BLOCKED = { ok: false, code: "check_failed", message: "We couldn't check that you're a person. If you use a content blocker, allow challenges.cloudflare.com and try again." } as const;
const UNFINISHED = { ok: false, code: "check_failed", message: "The check that you're a person didn't finish. Please try again, and tick the box if one appears." } as const;

let script: Promise<Turnstile> | null = null;
const loadTurnstile = () => (script ??= new Promise<Turnstile>((resolve, reject) => {
  const tag = document.createElement("script");
  tag.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  tag.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("blocked")));
  tag.onerror = () => { script = null; tag.remove(); reject(new Error("blocked")); };
  document.head.append(tag);
}));

let running: { quiet: boolean; result: Promise<Answer<unknown>> } | null = null;
/** Asks for the bot check, for whoever talks to the server in another way than send. */
export const passCheck = () => check(false);

/** Usually invisible. Two actions at once share one check. */
function check(quiet: boolean): Promise<Answer<unknown>> {
  if (running && (quiet || !running.quiet)) return running.result;
  const mine = { quiet, result: runCheck(quiet).finally(() => { if (running === mine) running = null; }) };
  running = mine;
  return mine.result;
}
async function runCheck(quiet: boolean): Promise<Answer<unknown>> {
  const { turnstileKey } = await getConfig().catch(() => ({ turnstileKey: undefined }));
  if (turnstileKey === undefined) return OFFLINE;
  if (turnstileKey === null) return { ok: false, code: "not_available", message: "This isn't available right now." };
  const turnstile = await loadTurnstile().catch(() => null);
  if (!turnstile) return BLOCKED;
  const box = document.createElement("div");
  box.className = "check-box";
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", "Confirm you're a person");
  const note = document.createElement("p");
  note.textContent = "Please tick the box to show you're a person.";
  note.setAttribute("role", "status");
  const place = document.createElement("div");
  box.append(place);
  document.body.append(box);
  let widget: string | undefined, timer = 0, errors = 0, blocked = false;
  const over = new AbortController();
  const token = await new Promise<string | null>(resolve => {
    timer = window.setTimeout(() => resolve(null), 30_000);
    widget = turnstile.render(place, {
      sitekey: turnstileKey, appearance: "interaction-only", callback: resolve,
      // The check tries again by itself after a hiccup, and shows a fresh box when one was left alone. 200500: its frame can't load. 1 and 4: retrying can't help.
      "error-callback": (code: unknown) => { blocked = String(code) === "200500"; if (++errors >= 3 || blocked || /^[14]/.test(String(code))) resolve(null); return true; },
      "unsupported-callback": () => resolve(null),
      // The visitor now has something to do, so give them time.
      "before-interactive-callback": () => {
        if (quiet) return resolve(null);
        clearTimeout(timer);
        timer = window.setTimeout(() => resolve(null), 180_000);
        box.classList.add("check-asks");
        box.prepend(note);
        box.addEventListener("click", e => { if (e.target === box) resolve(null); }); // a tap beside it closes it
        addEventListener("keydown", e => { if (e.key === "Escape") resolve(null); }, { signal: over.signal });
      },
    });
  });
  clearTimeout(timer);
  over.abort();
  if (widget) turnstile.remove(widget);
  box.remove();
  return token ? once("POST", "/api/verify", { token }) : blocked ? BLOCKED : UNFINISHED;
}
