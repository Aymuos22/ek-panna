import { type ReactNode, useEffect, useRef, useState } from "react";
import type { AccountState } from "../shared/api.ts";
import { useAccount } from "./account.ts";
import { forgetAsked } from "./notifications.tsx";
import { send } from "./send.ts";
import { NewRecoveryCode, PasswordForm } from "./PasswordForm.tsx";
import { Link, LoadError, replaceQuery } from "./ui.tsx";

const PROBLEM: Record<string, string> = {
  failed: "We couldn't sign you in. Please try again.",
  cancelled: "You didn't finish signing in. Nothing has changed.",
};

export function AccountPage() {
  const [state, retry] = useAccount();
  const [problem] = useState(() => PROBLEM[new URLSearchParams(location.search).get("signin") ?? ""]);
  useEffect(() => { if (problem) replaceQuery({}); }, [problem]);
  return (
    <main className="mx-auto max-w-3xl px-5 pb-16">
      <Link to="/" className="inline-flex min-h-11 items-center py-3 text-leaf underline underline-offset-2">All books</Link>
      <h1 className="font-serif text-3xl font-semibold">Your account</h1>
      {problem && <p role="alert" className="mt-4 rounded border border-brick px-4 py-3 text-brick">{problem}</p>}
      {state === "loading" && <p role="status" className="mt-6">Loading your account…</p>}
      {state === "error" && <div className="mt-6"><LoadError what="your account" retry={retry} /></div>}
      {typeof state === "object" && (state.account ? <SignedIn account={state.account} /> : <SignedOut how={state.signIn} password={state.password} />)}
    </main>
  );
}

function SignedOut({ how, password }: { how: AccountState["signIn"]; password: boolean }) {
  if (!how && !password) return <p className="mt-4 max-w-prose">Signing in isn't available right now. You can still listen to every finished story.</p>;
  return (
    <>
      <p className="mt-4 max-w-prose">Sign in to see your requests, news and feedback on all your devices. What you've done on this device comes with you.</p>
      <p className="mt-2 max-w-prose">You don't need an account to listen.</p>
      {how && (how === "google"
        ? <a href="/api/auth/google" className="mt-6 inline-block rounded"><img src="/google-sign-in.png" alt="Sign in with Google" width="216" height="48" /></a>
        : <a href="/api/auth/google" className="mt-6 inline-flex min-h-12 items-center rounded bg-leaf px-5 text-white">Sign in with the sample account</a>)}
      {how && (how === "google"
        ? <p className="mt-4 max-w-prose text-sm text-muted">From Google we keep only your name, email address and account number. You can delete your account here at any time.</p>
        : <p className="mt-4 max-w-prose text-sm text-muted">This is the sample version, so that account is pretend and Google isn't contacted.</p>)}
      {password && <PasswordForm />}
    </>
  );
}

/** Stops this device's notifications, so the next person to use it doesn't get them. Returns the address to forget. */
async function stopNotifications(): Promise<string | undefined> {
  try {
    const subscription = await (await navigator.serviceWorker?.getRegistration())?.pushManager.getSubscription();
    await subscription?.unsubscribe();
    return subscription?.endpoint;
  } catch { return undefined; }
}

function SignedIn({ account: { name, email, by, admin } }: { account: NonNullable<AccountState["account"]> }) {
  const [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [failed, setFailed] = useState("");
  const question = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (asking) question.current?.focus(); }, [asking]);
  const leave = async (what: "sign-out" | "delete") => {
    setBusy(true); setFailed("");
    const r = await send("POST", `/api/account/${what}`, { endpoint: await stopNotifications() });
    if (!r.ok) { setFailed(r.message); return setBusy(false); }
    forgetAsked();
    location.assign("/"); // a full load, so nothing of the account stays on the screen
  };
  const button = "min-h-12 cursor-pointer rounded border px-5 disabled:opacity-60";
  return (
    <>
      <p className="mt-4 text-lg font-semibold break-words">{name ?? email}</p>
      {name && <p className="break-all text-muted">{email}</p>}
      <Links>
        <Link to="/requests" className="inline-flex min-h-11 items-center text-leaf underline underline-offset-2">My requests</Link>
        {admin && <Link to="/review" className="inline-flex min-h-11 items-center text-leaf underline underline-offset-2">Texts to approve</Link>}
        {admin && <Link to="/admin" className="inline-flex min-h-11 items-center text-leaf underline underline-offset-2">Feedback and clicks</Link>}
      </Links>
      {failed && <p role="alert" className="mt-4 text-brick">{failed}</p>}
      <button disabled={busy} onClick={() => void leave("sign-out")} className={`mt-6 border-leaf text-leaf ${button}`}>Sign out</button>
      {by === "password" && <NewRecoveryCode email={email} />}
      <section className="mt-10 border-t border-rule pt-6">
        {!asking && <button onClick={() => setAsking(true)} className="min-h-11 cursor-pointer text-brick underline underline-offset-2">Delete my account</button>}
        {asking && (
          <>
            <h2 ref={question} tabIndex={-1} className="font-serif text-2xl font-semibold outline-none">Delete your account?</h2>
            <p className="mt-2 max-w-prose">This removes your name, email address, requests, news and feedback for good. Finished stories stay in the library.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button disabled={busy} onClick={() => void leave("delete")} className={`border-brick bg-brick text-white ${button}`}>Delete my account</button>
              <button disabled={busy} onClick={() => setAsking(false)} className={`border-leaf text-leaf ${button}`}>Keep it</button>
            </div>
          </>
        )}
      </section>
    </>
  );
}
const Links = ({ children }: { children: ReactNode }) => <div className="mt-4 flex flex-wrap gap-x-6">{children}</div>;
