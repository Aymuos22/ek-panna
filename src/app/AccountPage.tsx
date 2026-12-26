import { useEffect, useRef, useState } from "react";
import type { Account, AccountState } from "../shared/api.ts";
import { useAccount } from "./account.ts";
import { LabelledKey, LampOut } from "./art/ornaments.tsx";
import { Book, CONTENTS, Page, Ruled } from "./book.tsx";
import { forgetAsked, useReaderNav } from "./notifications.tsx";
import { send } from "./send.ts";
import { NewRecoveryCode, PasswordForm } from "./PasswordForm.tsx";
import { Link, LoadError, replaceQuery } from "./ui.tsx";

const PROBLEM: Record<string, string> = {
  failed: "We couldn't sign you in. Please try again.",
  cancelled: "You didn't finish signing in. Nothing has changed.",
};

/** What an account is for on one page, and the form or the buttons on the other. */
export function AccountPage() {
  const [state, retry] = useAccount();
  const [problem] = useState(() => PROBLEM[new URLSearchParams(location.search).get("signin") ?? ""]);
  useEffect(() => { if (problem) replaceQuery({}); }, [problem]);
  const { news, links } = useReaderNav("/account");
  const known = typeof state === "object" ? state : null, account = known?.account, canSignIn = known && (known.signIn || known.password);
  return (
    <main>
      <Book before={CONTENTS}>
        <Page folio="Account" head={<><Link to="/" className="link">Contents</Link><div className="flex shrink-0 gap-2 sm:gap-6 lg:hidden">{links}</div></>}>
          <p role="status">{news}</p>
          <h1 className="mt-4 text-3xl font-semibold lg:mt-10">Your account</h1>
          {problem && <p role="alert" className="mt-4 border-l-4 border-ribbon pl-4">{problem}</p>}
          {account && <Who account={account} />}
          {known && !account && (canSignIn
            ? <div className="mt-4 max-w-prose space-y-4"><p>Sign in to see your requests, news and feedback on all your devices. What you've done on this device comes with you.</p><p>You don't need an account to listen.</p>{known.password && known.signIn && <WithGoogle how={known.signIn} />}</div>
            : <p className="mt-4 max-w-prose">Signing in isn't available right now. You can still listen to every finished story.</p>)}
          <div className={`drawing-alone mt-12 max-lg:hidden ${known?.password && known.signIn && !account ? "low:hidden" : ""}`}><LabelledKey /></div>
        </Page>
        <Page folio={account ? "Settings" : canSignIn ? "Sign in" : undefined} quietHead head={<div className="ml-auto flex gap-6">{links}</div>}>
          <div className="pt-4 lg:pt-10">
            {state === "loading" && <Ruled label="Loading your account" />}
            {state === "error" && <LoadError what="your account" drawing={<LampOut />} retry={retry} />}
            {account && <SignedIn account={account} />}
            {known && !account && canSignIn && (known.password ? <div className="max-lg:border-t max-lg:border-gold max-lg:pt-8"><PasswordForm /></div> : known.signIn && <WithGoogle how={known.signIn} />)}
          </div>
        </Page>
      </Book>
    </main>
  );
}

function WithGoogle({ how }: { how: NonNullable<AccountState["signIn"]> }) {
  return (
    <div className="pt-4">
      {how === "google"
        ? <a href="/api/auth/google" className="inline-block"><img src="/google-sign-in.png" alt="Sign in with Google" width="216" height="48" /></a>
        : <a href="/api/auth/google" className="btn">Sign in with the sample account</a>}
      <p className="mt-4 max-w-prose text-base text-muted">{how === "google"
        ? "From Google we keep only your name, email address and account number. You can delete your account here at any time."
        : "This is the sample version, so that account is pretend and Google isn't contacted."}</p>
    </div>
  );
}

function Who({ account: { name, email, admin } }: { account: Account }) {
  return (
    <>
      <p className="mt-4 text-xl font-semibold break-words">{name ?? email}</p>
      {name && <p className="text-base break-all text-muted">{email}</p>}
      <div className="mt-4 flex flex-wrap gap-x-6">
        <Link to="/requests" className="link">My requests</Link>
        {admin && <Link to="/review" className="link">Texts to approve</Link>}
        {admin && <Link to="/admin" className="link">Feedback and clicks</Link>}
      </div>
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

function SignedIn({ account: { email, by } }: { account: Account }) {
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
  return (
    <>
      {failed && <p role="alert" className="mb-4 border-l-4 border-ribbon pl-4">{failed}</p>}
      <button disabled={busy} onClick={() => void leave("sign-out")} className="btn-quiet">Sign out</button>
      {by === "password" && <NewRecoveryCode email={email} />}
      <section className="mt-10 border-t border-gold pt-8">
        {!asking && <button onClick={() => setAsking(true)} className="link text-ribbon">Delete my account</button>}
        {asking && (
          <>
            <h2 ref={question} tabIndex={-1} className="text-2xl font-semibold outline-none">Delete your account?</h2>
            <p className="mt-2 max-w-prose">This removes your name, email address, requests, news and feedback for good. Finished stories stay in the library.</p>
            <div className="mt-6 flex flex-wrap gap-4">
              <button disabled={busy} onClick={() => void leave("delete")} className="btn-danger">Delete my account</button>
              <button disabled={busy} onClick={() => setAsking(false)} className="btn-quiet">Keep it</button>
            </div>
          </>
        )}
      </section>
    </>
  );
}
