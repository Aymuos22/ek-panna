import { type FormEvent, useEffect, useRef, useState } from "react";
import type { Candidate } from "../shared/api.ts";
import { LANGUAGES, languageName } from "../shared/languages.ts";
import { CardDrawer } from "./art/ornaments.tsx";
import { Book, CONTENTS, Page, Slip, Stamp, Tabs } from "./book.tsx";
import { NotifyMe, rememberAsked, useReaderNav } from "./notifications.tsx";
import { type Answer, send } from "./send.ts";
import { Link, go } from "./ui.tsx";

const deviceLanguage = () => LANGUAGES.find(l => navigator.languages.some(n => n.split("-")[0] === l.code.split("-")[0] && l.code !== "en-IN"))?.code ?? "hi-IN";
export const PROMISE = "We're creating your story. You can leave this page; we'll notify you when it's done.";

type Stage =
  | { at: "form"; busy?: boolean; problem?: string }
  | { at: "pick"; books: Candidate[]; busy?: string; problem?: { id: string; text: string } }
  | { at: "asked"; book: Candidate; on: string };

/** Type a title, pick the right book, and the server decides. Every fact comes from Wikidata, not from the visitor. */
function RequestSlip({ initial = "", heading: H }: { initial?: string; heading: "h2" | "h3" }) {
  const [title, setTitle] = useState(initial), [author, setAuthor] = useState("");
  const [language, setLanguage] = useState<string>(deviceLanguage);
  const [stage, setStage] = useState<Stage>({ at: "form" });

  // The button that was pressed is gone after each step, so the keyboard and screen readers go on from the top of the slip.
  const top = useRef<HTMLHeadingElement>(null), shown = useRef(stage.at);
  useEffect(() => { if (shown.current !== stage.at) { shown.current = stage.at; top.current?.focus(); } }, [stage.at]);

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
    setStage({ at: "asked", book: b, on: new Date().toISOString() });
  };

  const inLanguage = languageName(language);
  if (stage.at === "asked") {
    const { book, on } = stage;
    return (
      <Slip end={inLanguage}>
        <H ref={top} tabIndex={-1} className="text-xl font-semibold wrap-anywhere outline-none">{book.title}<span className="sr-only"> in {inLanguage}</span></H>
        <p className="text-base text-muted">{book.author}</p>
        <p className="mt-4"><Stamp at={on}>Requested</Stamp></p>
        <p role="status" className="mt-4">{PROMISE}</p>
        <NotifyMe />
        <Link to="/requests" className="link mt-4">See my requests</Link>
      </Slip>
    );
  }
  if (stage.at === "pick") {
    const { books, busy, problem } = stage;
    return (
      <Slip end={inLanguage}>
        <H ref={top} tabIndex={-1} className="text-xl font-semibold outline-none">{books.length === 1 ? "Is this the book?" : "Which book is it?"}</H>
        <ul className="mt-4 divide-y divide-gold border-y border-gold">
          {books.map(b => (
            <li key={b.id} className="py-4 wrap-anywhere">
              <p className="font-semibold">{b.title}{b.titleNative && b.titleNative !== b.title && <span className="font-normal"> {b.titleNative}</span>}</p>
              <p className="text-base text-muted">{[b.author, b.year].filter(Boolean).join(", ")}</p>
              {b.bookId
                ? <Link to={`/book/${b.bookId}`} className="btn mt-4">Open this book</Link>
                : problem?.id === b.id
                  ? <p role="alert" className="mt-4 border-l-4 border-ribbon pl-4 text-base">{problem.text}</p>
                  : <button type="button" onClick={() => ask(books, b)} disabled={busy !== undefined} className="btn mt-4">{busy === b.id ? "Checking the rights and the text…" : `Request it in ${inLanguage}`}</button>}
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setStage({ at: "form" })} className="link mt-2">Change my request</button>
      </Slip>
    );
  }
  return (
    <Slip>
      <H ref={top} tabIndex={-1} className="sr-only">Your request</H>
      <form onSubmit={find} className="space-y-4 sm:space-y-6">
        <label className="block">Title<input value={title} onChange={e => setTitle(e.target.value)} required maxLength={100} autoComplete="off" className="field" /></label>
        <label className="block">Author <span className="text-muted">(optional)</span><input value={author} onChange={e => setAuthor(e.target.value)} maxLength={100} autoComplete="off" className="field" /></label>
        <label className="block">Tell me the story in
          <select value={language} onChange={e => setLanguage(e.target.value)} className="field cursor-pointer">
            {LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.native === l.name ? l.name : `${l.native} (${l.name})`}</option>)}
          </select>
        </label>
        <button disabled={stage.busy || !title.trim()} className="btn">{stage.busy ? "Looking…" : "Find the book"}</button>
        {stage.problem && <p role="alert" className="border-l-4 border-ribbon pl-4 text-base">{stage.problem}</p>}
      </form>
    </Slip>
  );
}

const RULES = "We can use Indian and English novels that are out of copyright in India and typed out in full on Wikisource.";

/** The slip under its own heading, for a page that is about something else. */
export function RequestBook({ initial }: { initial?: string }) {
  return <section><h2 className="text-2xl font-semibold">Request a book</h2><p className="mt-2 mb-6 text-base text-muted">{RULES}</p><RequestSlip initial={initial} heading="h3" /></section>;
}

export function RequestPage() {
  const { news, links, unread } = useReaderNav("/request");
  return (
    <main className="pb-16 lg:pb-0">
      <Book before={CONTENTS}>
        <Page folio="Requests" head={<><Link to="/" className="link">Contents</Link><div className="flex shrink-0 gap-2 sm:gap-6 lg:hidden">{links}</div></>}>
          <p role="status">{news}</p>
          <h1 className="mt-2 text-3xl font-semibold lg:mt-10">Request a book</h1>
          <p className="mt-4 max-w-prose text-muted">{RULES}</p>
          <div className="drawing-alone mt-12 max-lg:hidden"><CardDrawer /></div>
        </Page>
        <Page folio="Slip" quietHead head={<div className="ml-auto flex gap-6">{links}</div>}>
          <div className="lg:mt-10"><RequestSlip heading="h2" /></div>
        </Page>
      </Book>
      <RequestTabs at="/request" unread={unread} />
    </main>
  );
}

export const RequestTabs = ({ at, unread }: { at: "/request" | "/requests"; unread: number }) => (
  <Tabs items={[
    { label: "Contents", to: "/" },
    { label: "Request a book", to: "/request", current: at === "/request" },
    { label: <>My requests{unread > 0 && <span className="font-semibold text-ribbon"> ({unread}<span className="sr-only"> new</span>)</span>}</>, to: "/requests", current: at === "/requests" },
  ]} />
);
