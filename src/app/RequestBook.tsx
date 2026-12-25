import { type FormEvent, useState } from "react";
import type { Candidate } from "../shared/api.ts";
import { LANGUAGES, languageName } from "../shared/languages.ts";
import { NotifyMe, rememberAsked } from "./notifications.tsx";
import { type Answer, send } from "./send.ts";
import { Link, go } from "./ui.tsx";

const field = "mt-1 min-h-12 w-full rounded border border-muted bg-white px-3 text-lg";
const button = "min-h-12 cursor-pointer rounded bg-leaf px-6 text-white disabled:opacity-70";
const deviceLanguage = () => LANGUAGES.find(l => navigator.languages.some(n => n.split("-")[0] === l.code.split("-")[0] && l.code !== "en-IN"))?.code ?? "hi-IN";
export const PROMISE = "We're creating your story. You can leave this page; we'll notify you when it's done.";

type Stage =
  | { at: "form"; busy?: boolean; problem?: string }
  | { at: "pick"; books: Candidate[]; busy?: string; problem?: { id: string; text: string } }
  | { at: "asked"; title: string; bookId: string };

/** Type a title, pick the right book, and the server decides. Every fact comes from Wikidata, not from the visitor. */
export function RequestBook({ initial = "", heading: H = "h2" }: { initial?: string; heading?: "h1" | "h2" }) {
  const [title, setTitle] = useState(initial), [author, setAuthor] = useState("");
  const [language, setLanguage] = useState<string>(deviceLanguage);
  const [stage, setStage] = useState<Stage>({ at: "form" });

  const find = async (e: FormEvent) => {
    e.preventDefault();
    if (stage.at === "form" && stage.busy) return;
    setStage({ at: "form", busy: true });
    const r: Answer<{ books: Candidate[] }> = await send("POST", "/api/requests/search", { title: title.trim(), author: author.trim() });
    if (!r.ok) return setStage({ at: "form", problem: r.message });
    setStage(r.data.books.length ? { at: "pick", books: r.data.books } : { at: "form", problem: "We couldn't find that novel. Check the spelling, or type the title in its own script." });
  };
  const ask = async (books: Candidate[], b: Candidate) => {
    setStage({ at: "pick", books, busy: b.id });
    const r: Answer<{ state: "ready" | "making"; bookId: string }> = await send("POST", "/api/requests", { id: b.id, language });
    if (!r.ok) return setStage({ at: "pick", books, problem: { id: b.id, text: r.message } });
    if (r.data.state === "ready") return go(`/listen/${r.data.bookId}/${language}`);
    rememberAsked();
    setStage({ at: "asked", title: b.title, bookId: r.data.bookId });
  };

  if (stage.at === "asked") {
    return (
      <section role="status">
        <H className="font-serif text-2xl font-semibold">{stage.title} in {languageName(language)}</H>
        <p className="mt-2 text-lg">{PROMISE}</p>
        <NotifyMe />
        <Link to="/requests" className="mt-4 inline-flex min-h-11 items-center text-leaf underline underline-offset-2">See my requests</Link>
      </section>
    );
  }
  if (stage.at === "pick") {
    const { books, busy, problem } = stage;
    return (
      <section>
        <H className="font-serif text-2xl font-semibold">{books.length === 1 ? "Is this the book?" : "Which book is it?"}</H>
        <ul className="mt-3 divide-y divide-rule border-y border-rule">
          {books.map(b => (
            <li key={b.id} className="py-4">
              <p className="font-serif text-xl font-semibold">{b.title}{b.titleNative && b.titleNative !== b.title && <span className="font-normal"> {b.titleNative}</span>}</p>
              <p>{[b.author, b.year].filter(Boolean).join(", ")}</p>
              {b.bookId
                ? <Link to={`/book/${b.bookId}`} className="mt-3 inline-flex min-h-12 items-center rounded bg-leaf px-6 text-white">Open this book</Link>
                : problem?.id === b.id
                  ? <p role="alert" className="mt-3 rounded bg-rule/60 px-3 py-2">{problem.text}</p>
                  : <button onClick={() => ask(books, b)} disabled={busy !== undefined} className={`mt-3 ${button}`}>{busy === b.id ? "Checking the rights and the text…" : `Request it in ${languageName(language)}`}</button>}
            </li>
          ))}
        </ul>
        <button onClick={() => setStage({ at: "form" })} className="mt-3 min-h-11 cursor-pointer text-leaf underline underline-offset-2">Change my request</button>
      </section>
    );
  }
  return (
    <section>
      <H className="font-serif text-2xl font-semibold">Request a book</H>
      <p className="mt-1 text-muted">We can use Indian and English novels that are out of copyright in India and typed out in full on Wikisource.</p>
      <form onSubmit={find} className="mt-4 space-y-4">
        <label className="block">Title<input value={title} onChange={e => setTitle(e.target.value)} required maxLength={100} autoComplete="off" className={field} /></label>
        <label className="block">Author <span className="text-muted">(optional)</span><input value={author} onChange={e => setAuthor(e.target.value)} maxLength={100} autoComplete="off" className={field} /></label>
        <label className="block">Tell me the story in
          <select value={language} onChange={e => setLanguage(e.target.value)} className={`${field} cursor-pointer`}>
            {LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.native === l.name ? l.name : `${l.native} (${l.name})`}</option>)}
          </select>
        </label>
        <button disabled={stage.busy || !title.trim()} className={button}>{stage.busy ? "Looking…" : "Find the book"}</button>
        {stage.problem && <p role="alert">{stage.problem}</p>}
      </form>
    </section>
  );
}

export function RequestPage() {
  return (
    <main className="mx-auto max-w-3xl px-5 pb-16">
      <Link to="/" className="mb-4 inline-flex min-h-11 items-center py-3 text-leaf underline underline-offset-2">All books</Link>
      <RequestBook heading="h1" />
    </main>
  );
}
