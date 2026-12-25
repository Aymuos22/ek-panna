import { useSyncExternalStore } from "react";

export type Theme = "day" | "night";
const KEY = "ek-panna-theme", CHANGED = "ek-panna-theme"; // index.html reads the same key before the first paint
const PAPER: Record<Theme, string> = { day: "#f6f1e7", night: "#1b1815" };
const current = (): Theme => (document.documentElement.dataset.theme === "night" ? "night" : "day");

function show(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", PAPER[theme]);
  dispatchEvent(new Event(CHANGED));
}
const hasChosen = () => { try { return localStorage.getItem(KEY) !== null; } catch { return false; } };
// Follows the device until the reader picks one here.
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", e => { if (!hasChosen()) show(e.matches ? "night" : "day"); });

const watch = (changed: () => void) => { addEventListener(CHANGED, changed); return () => removeEventListener(CHANGED, changed); };
export function useTheme(): [Theme, () => void] {
  const theme = useSyncExternalStore(watch, current);
  return [theme, () => {
    const next = theme === "night" ? "day" : "night";
    try { localStorage.setItem(KEY, next); } catch { /* private browsing: lasts until the page is closed */ }
    show(next);
  }];
}
