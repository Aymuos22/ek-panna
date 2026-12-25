import { useEffect, useRef, useState } from "react";
import type { Book, Feedback, Flashcard, Manifest } from "../shared/api.ts";
import { htmlLang, languageName, originalStoryLanguage } from "../shared/languages.ts";
import { type Target, bookLinks } from "../shared/links.ts";
import { COMMENT_LIMIT } from "../shared/voice.ts";
import { send as sendToServer } from "./send.ts";
import { ReadingPlan } from "./ReadingPlan.tsx";
import { Speak } from "./Speak.tsx";
import { Talk } from "./Talk.tsx";
import { LoadError, useApi } from "./ui.tsx";

const heading = "font-serif text-2xl font-semibold";

/** Cards, a conversation, feedback, the book, then a plan for reading it. Each part can be scrolled past. */
export function EndScreen({ manifest, book }: { manifest: Manifest; book: Book | null }) {
  return (
    <div className="mt-8 space-y-12">
      {manifest.cards.length > 0 && <Cards manifest={manifest} />}
      {book && <Talk book={book} manifest={manifest} />}
      <FeedbackForm bookId={manifest.bookId} language={manifest.language} />
      {book && <BookLinks book={book} language={manifest.language} />}
      {book && <ReadingPlan book={book} language={manifest.language} sample={manifest.sample} />}
    </div>
  );
}

function Cards({ manifest: { cards, language, original, sample } }: { manifest: Manifest }) {
  const [at, setAt] = useState(0);
  return (
    <section aria-labelledby="cards-title">
      <h2 id="cards-title" className={heading}>Think it over</h2>
      <p className="mt-1 text-muted">{sample ? "Sample cards" : "Written by AI from the book"}. Each answer is one way to read the story.</p>
      <Card key={at} card={cards[at]!} language={language} original={original} />
      <div className="mt-4 flex items-center justify-between">
        <button onClick={() => setAt(at - 1)} disabled={at === 0} className="min-h-11 cursor-pointer rounded px-1 text-leaf underline underline-offset-2 disabled:invisible">Previous</button>
        <p aria-live="polite" className="tabular-nums text-muted">Card {at + 1} of {cards.length}</p>
        <button onClick={() => setAt(at + 1)} disabled={at === cards.length - 1} className="min-h-11 cursor-pointer rounded px-1 text-leaf underline underline-offset-2 disabled:invisible">Next</button>
      </div>
    </section>
  );
}

function Card({ card, language, original }: { card: Flashcard; language: string; original: string }) {
  const [flipped, setFlipped] = useState(false);
  const [mine, setMine] = useState("");
  const lang = htmlLang(language);
  return (
    <>
      <button onClick={() => setFlipped(!flipped)} className="card mt-4 grid w-full cursor-pointer text-left" data-flipped={flipped}>
        <span aria-hidden={flipped} className="card-face flex flex-col justify-between rounded-lg bg-leaf p-5 text-white">
          <span lang={lang} className="block font-serif text-2xl leading-relaxed">{card.question}</span>
          <span className="mt-6 block text-sm underline underline-offset-2">Show one answer</span>
        </span>
        <span aria-hidden={!flipped} className="card-face card-back flex flex-col justify-between rounded-lg border border-rule bg-white p-5">
          <span className="block">
            <span lang={lang} className="block font-serif text-xl leading-relaxed font-semibold">{card.answer}</span>
            <span lang={lang} className="mt-3 block font-serif text-lg leading-relaxed">{card.reasoning}</span>
            <span className="mt-4 block border-t border-rule pt-3 text-sm text-muted">From the book</span>
            <span lang={htmlLang(original)} className="mt-1 block font-serif leading-relaxed">{card.quote}</span>
            {card.quoteTranslated && <span className="mt-1 block text-sm leading-relaxed text-muted">Our translation: <span lang={lang}>{card.quoteTranslated}</span></span>}
          </span>
          <span className="mt-5 block text-sm text-leaf underline underline-offset-2">Back to the question</span>
        </span>
      </button>
      <label className="mt-4 block">
        <span className="text-sm text-muted">Your own answer, if you like. Only you see it, and it isn't saved.</span>
        <textarea value={mine} onChange={e => setMine(e.target.value)} rows={2} className="mt-1 block w-full rounded border border-rule bg-white p-3" />
      </label>
    </>
  );
}

const WANTS = [["yes", "Yes"], ["maybe", "Maybe"], ["no", "No"]] as const;
const chip = "flex min-h-12 cursor-pointer items-center rounded border border-rule bg-white px-5 has-checked:border-leaf has-checked:bg-leaf has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-leaf";

function FeedbackForm({ bookId, language }: { bookId: string; language: string }) {
  const url = `/api/stories/${encodeURIComponent(bookId)}/${encodeURIComponent(language)}/feedback`;
  const [state, retry] = useApi<{ feedback: Feedback | null }>(url);
  return (
    <section aria-labelledby="feedback-title">
      <h2 id="feedback-title" className={heading}>How was it?</h2>
      <p className="mt-1 text-muted">Optional, and you don't need an account.</p>
      {state.kind === "loading" && <div role="status" className="mt-4 h-40 rounded bg-rule motion-safe:animate-pulse"><span className="sr-only">Loading your feedback</span></div>}
      {(state.kind === "error" || state.kind === "missing") && <div className="mt-4"><LoadError what="your feedback" retry={retry} /></div>}
      {state.kind === "ready" && <Form url={url} saved={state.data.feedback} />}
    </section>
  );
}

function Form({ url, saved }: { url: string; saved: Feedback | null }) {
  const [stars, setStars] = useState(saved?.stars ?? null);
  const [wants, setWants] = useState(saved?.wantsToRead ?? null);
  const [comment, setComment] = useState(saved?.comment ?? "");
  const [sent, setSent] = useState(saved !== null);
  const [status, setStatus] = useState<"idle" | "busy" | "saved">("idle");
  const [problem, setProblem] = useState("");
  const edit = <T,>(set: (v: T) => void) => (v: T) => { set(v); setStatus("idle"); setProblem(""); };
  const empty = stars === null && wants === null && !comment.trim();
  const send = async () => {
    setStatus("busy");
    const r = await sendToServer("PUT", url, { stars, wantsToRead: wants, comment });
    setStatus(r.ok ? "saved" : "idle");
    setProblem(r.ok ? "" : r.message);
    if (r.ok) setSent(true);
  };
  /** Adds what was said to what is there. False if it didn't all fit. */
  const add = (said: string) => {
    const all = [comment.trim(), said].filter(Boolean).join(" "), fits = all.length <= COMMENT_LIMIT, room = all.slice(0, COMMENT_LIMIT);
    edit(setComment)(fits ? all : room.slice(0, Math.max(room.lastIndexOf(" "), comment.trim().length)));
    return fits;
  };
  return (
    <form className="mt-4 space-y-6" onSubmit={e => { e.preventDefault(); void send(); }}>
      <fieldset>
        <legend>Rate the story</legend>
        <div className="mt-1 -ml-1.5 flex">
          {[1, 2, 3, 4, 5].map(n => (
            <label key={n} className="grid size-12 cursor-pointer place-items-center rounded has-focus-visible:outline-3 has-focus-visible:outline-leaf">
              <input type="radio" name="stars" checked={stars === n} onChange={() => edit(setStars)(n)} className="sr-only" aria-label={n === 1 ? "1 star" : `${n} stars`} />
              <svg viewBox="0 0 24 24" className={`size-9 ${stars !== null && n <= stars ? "fill-brick stroke-brick" : "fill-none stroke-muted"}`} strokeWidth="1.5" strokeLinejoin="round" aria-hidden><path d="M12 3L14.8 8.9L21.2 9.7L16.5 14.1L17.7 20.5L12 17.4L6.3 20.5L7.5 14.1L2.8 9.7L9.2 8.9Z" /></svg>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Did this make you want to read the book?</legend>
        <div className="mt-2 flex gap-2">
          {WANTS.map(([value, label]) => (
            <label key={value} className={chip}><input type="radio" name="wants" checked={wants === value} onChange={() => edit(setWants)(value)} className="sr-only" />{label}</label>
          ))}
        </div>
      </fieldset>
      <div>
      <label className="block">Anything to add?
        <textarea value={comment} maxLength={COMMENT_LIMIT} onChange={e => edit(setComment)(e.target.value)} rows={3} className="mt-2 block w-full rounded border border-rule bg-white p-3" />
        {comment.length >= 400 && <span className="mt-1 block text-sm tabular-nums text-muted">{COMMENT_LIMIT - comment.length} characters left</span>}
      </label>
      <Speak url={url.replace(/feedback$/, "dictate")} onText={add} />
      </div>
      <div>
        <button disabled={empty || status === "busy"} className="min-h-12 cursor-pointer rounded bg-leaf px-6 text-white disabled:cursor-default disabled:opacity-50">{sent ? "Update feedback" : "Send feedback"}</button>
        <p role="status" className="mt-2 min-h-6">
          {status === "saved" && "Thank you. You can come back and change this on this device."}
          {problem}
        </p>
      </div>
    </form>
  );
}

/** Counting must never hold up the link, so nothing waits for this. */
export const countClick = (bookId: string, language: string, target: Target) => void sendToServer("POST", `/api/books/${encodeURIComponent(bookId)}/clicks`, { target, language }, { quiet: true });

export function BookLinks({ book, language }: { book: Book; language: string }) {
  const links = bookLinks(book, language);
  const count = (target: Target) => countClick(book.id, language, target);
  const link = (target: Target, label: string, style: string) => (
    <a href={links[target]} target="_blank" rel="noopener noreferrer" onClick={() => count(target)} onAuxClick={e => { if (e.button === 1) count(target); }}
      className={`flex min-h-12 items-center justify-center rounded px-6 ${style}`}>{label}</a>
  );
  return (
    <section aria-labelledby="read-title">
      <h2 id="read-title" className={heading}>Read the book</h2>
      <p className="mt-1">{book.title} by {book.author.name}. Links open in a new tab.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {link("amazon", "Find it on Amazon", "bg-leaf text-white")}
        {link("flipkart", "Find it on Flipkart", "bg-leaf text-white")}
        {link("free", `Read free in ${languageName(originalStoryLanguage(book.originalLanguage))}`, "border border-leaf text-leaf")}
      </div>
    </section>
  );
}

/** Brings the end of the story into view, for the eye and for screen readers. */
export function Arrive({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  }, []);
  return <div ref={ref} tabIndex={-1} className="scroll-mt-4 outline-none">{children}</div>;
}
