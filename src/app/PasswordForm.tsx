import { type FormEvent, useEffect, useRef, useState } from "react";
import { PASSWORD_MAX, PASSWORD_MIN, loginOf, passwordKey } from "../shared/password.ts";
import { send } from "./send.ts";

type Mode = "sign-in" | "sign-up" | "recover";
const TITLE: Record<Mode, string> = { "sign-in": "Sign in with email", "sign-up": "Create an account", recover: "Set a new password" };
const BUTTON: Record<Mode, string> = { "sign-in": "Sign in", "sign-up": "Create account", recover: "Set password and sign in" };
const input = "mt-1 block h-12 w-full rounded border border-rule bg-white px-3", link = "min-h-11 cursor-pointer text-leaf underline underline-offset-2";
const main = "min-h-12 cursor-pointer rounded bg-leaf px-6 text-white disabled:opacity-60";
const enter = () => location.assign("/account"); // a full load, so every part of the app sees the account

export function PasswordForm() {
  const [mode, setMode] = useState<Mode>("sign-in");
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), [shown, setShown] = useState(false);
  const [recovery, setRecovery] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const change = (to: Mode) => { setMode(to); setProblem(""); title.current?.focus(); };
  if (recovery) return <RecoveryCode code={recovery} done={enter} />;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), login = loginOf(f.get("email")), password = String(f.get("password"));
    if (!login) return setProblem("Type an email address, like name@example.com.");
    if (mode !== "sign-in") {
      if ([...password].length < PASSWORD_MIN) return setProblem(`Use at least ${PASSWORD_MIN} characters for the password.`);
      if (password.trim().toLowerCase() === login || /^(.)\1*$/su.test(password)) return setProblem("That password is too easy to guess. Try a few unrelated words.");
    }
    setBusy(true); setProblem("");
    try {
      const r = await send<{ recovery: string } | null>("POST", `/api/account/${mode}`, { email: login, key: await passwordKey(login, password), code: f.get("code") ?? undefined });
      if (!r.ok) return setProblem(r.message);
      if (r.data) return setRecovery(r.data.recovery);
      enter();
    } catch { setProblem("This browser couldn't prepare the password. Please update it, or try another one."); } finally { setBusy(false); }
  };
  const isNew = mode !== "sign-in";
  return (
    <section className="mt-8 max-w-sm border-t border-rule pt-6">
      <h2 ref={title} tabIndex={-1} className="font-serif text-2xl font-semibold outline-none">{TITLE[mode]}</h2>
      {mode === "recover" && <p className="mt-2">Use the recovery code you saved when you made the account. All your devices will be signed out.</p>}
      <form noValidate onSubmit={e => void submit(e)} className="mt-4 space-y-4">
        <label className="block">Email address<input name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={254} className={input} /></label>
        {mode === "recover" && <label className="block">Recovery code<input name="code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={100} className={input} /></label>}
        <div>
          <label className="block">{mode === "recover" ? "New password" : "Password"}
            <input key={isNew ? "new" : "old"} name="password" type={shown ? "text" : "password"} autoComplete={isNew ? "new-password" : "current-password"} autoCapitalize="none" spellCheck={false} maxLength={PASSWORD_MAX} aria-describedby={isNew ? "password-help" : undefined} className={input} /></label>
          {isNew && <p id="password-help" className="mt-1 text-sm text-muted">At least {PASSWORD_MIN} characters. A few unrelated words work well.</p>}
          <label className="mt-1 inline-flex min-h-11 cursor-pointer items-center gap-2"><input type="checkbox" checked={shown} onChange={e => setShown(e.target.checked)} className="size-5 accent-leaf" />Show password</label>
        </div>
        {mode === "sign-up" && <p className="text-sm text-muted">We never send email. You'll get a recovery code to save, in case you forget the password.</p>}
        {problem && <p role="alert" className="text-brick">{problem}</p>}
        <button disabled={busy} className={main}>{busy ? "One moment…" : BUTTON[mode]}</button>
      </form>
      <div className="mt-4 flex flex-wrap gap-x-6">
        {mode !== "sign-up" && <button onClick={() => change("sign-up")} className={link}>Create an account</button>}
        {mode !== "sign-in" && <button onClick={() => change("sign-in")} className={link}>I have an account</button>}
        {mode === "sign-in" && <button onClick={() => change("recover")} className={link}>I forgot my password</button>}
      </div>
    </section>
  );
}

/** The only time the code can be seen: the server keeps just a hash. */
function RecoveryCode({ code, done }: { code: string; done: () => void }) {
  const title = useRef<HTMLHeadingElement>(null), [copied, setCopied] = useState("");
  useEffect(() => { title.current?.focus(); }, []);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, []);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => { if (leaving) done(); }, [leaving]);
  if (leaving) return null; // the warning above is gone before the page changes
  return (
    <section className="mt-8 max-w-md rounded border border-leaf p-5">
      <h2 ref={title} tabIndex={-1} className="font-serif text-2xl font-semibold outline-none">Save your recovery code</h2>
      <p className="mt-2">This is the only way back in if you forget your password. We can't show it again. Any older code has stopped working.</p>
      <p className="mt-4 rounded bg-white px-3 py-3 font-mono text-lg break-words select-all">{code}</p>
      <p role="status" className="mt-1 min-h-6 text-sm text-muted">{copied}</p>
      <div className="mt-2 flex flex-wrap gap-3">
        <button onClick={() => navigator.clipboard.writeText(code).then(() => setCopied("Copied."), () => setCopied("Copying didn't work. Please write it down."))} className="min-h-12 cursor-pointer rounded border border-leaf px-5 text-leaf">Copy</button>
        <button onClick={() => setLeaving(true)} className={main}>I've saved it</button>
      </div>
    </section>
  );
}

/** For someone signed in who lost their code. */
export function NewRecoveryCode({ email }: { email: string }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), [code, setCode] = useState<string | null>(null);
  if (code) return <RecoveryCode code={code} done={() => { setCode(null); setOpen(false); }} />;
  if (!open) return <button onClick={() => setOpen(true)} className={`mt-4 block ${link}`}>Get a new recovery code</button>;
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password"));
    setBusy(true); setProblem("");
    try {
      const r = await send<{ recovery: string }>("POST", "/api/account/recovery-code", { key: await passwordKey(email, password) });
      if (r.ok) setCode(r.data.recovery); else setProblem(r.message);
    } catch { setProblem("This browser couldn't prepare the password."); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={e => void submit(e)} className="mt-6 max-w-sm space-y-4">
      <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
      <label className="block">Type your password to get a new recovery code<input autoFocus name="password" type="password" autoComplete="current-password" maxLength={PASSWORD_MAX} className={input} /></label>
      {problem && <p role="alert" className="text-brick">{problem}</p>}
      <button disabled={busy} className={main}>{busy ? "One moment…" : "Get a new code"}</button>
    </form>
  );
}
