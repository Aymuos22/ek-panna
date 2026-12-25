import { useCallback, useEffect, useState } from "react";
import type { AccountState } from "../shared/api.ts";

let asked: Promise<AccountState> | null = null;
/** Asked once per page load: signing in and out both reload the page. */
const getAccount = () => (asked ??= fetch("/api/account").then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<AccountState>; }).catch(e => { asked = null; throw e; }));

export function useAccount(): [AccountState | "loading" | "error", () => void] {
  const [state, setState] = useState<AccountState | "loading" | "error">("loading");
  const load = useCallback(() => { setState("loading"); getAccount().then(setState, () => setState("error")); }, []);
  useEffect(load, [load]);
  return [state, load];
}
