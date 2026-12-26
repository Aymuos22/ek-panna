import { type KeyboardEvent, type CSSProperties, type ReactNode, useDeferredValue, useEffect, useState } from "react";
import type { Book as BookInfo, Feedback, Flashcard, Manifest } from "../shared/api.ts";
import { htmlLang, languageName, originalStoryLanguage } from "../shared/languages.ts";
import { type Target, bookLinks } from "../shared/links.ts";
import { COMMENT_LIMIT } from "../shared/voice.ts";
import { SmallCover } from "./art/cover.tsx";
import { LampOut, Ornament } from "./art/ornaments.tsx";
import { Book, Page, Ruled, Slip, type Way } from "./book.tsx";
import { send as sendToServer } from "./send.ts";
import { ReadingPlan } from "./ReadingPlan.tsx";
import { Speak } from "./Speak.tsx";
import { Talk } from "./Talk.tsx";
import { TalkToAuthor } from "./TalkToAuthor.tsx";
import { isCovered } from "./turn.ts";
import { Link, LoadError, useApi } from "./ui.tsx";

const heading = "text-xl font-semibold";

/** After the story: cards, a conversation and the book itself on one page, facing the afterword with feedback and a plan for reading. */
type Spread = { heads: readonly [ReactNode, ReactNode]; back: Way };
export function EndScreen({ manifest, book, heads, back }: { manifest: Manifest; book: BookInfo | null } & Spread) {
  const rest = useDeferredValue(true, !isCovered()); // what lies further down comes a step later, while the turning page still hides it
  return (
    <Book before={back}>
      <Page head={heads[0]} folio={manifest.cards.length > 0 ? "Flashcards" : undefined}>
        <div className="space-y-12 pt-2">
          {manifest.cards.length > 0 ? <Cards manifest={manifest} genre={book?.genre?.id ?? ""} /> : <p lang={htmlLang(manifest.language)} className="py-16 text-center text-2xl text-muted max-lg:hidden">{manifest.title}</p>}
          {rest && book && <TalkToAuthor book={book} language={manifest.language} instead={<Talk book={book} manifest={manifest} />} />}
          {rest && book && <BookLinks book={book} language={manifest.language} />}
        </div>
      </Page>
      <Page quietHead head={heads[1]} folio="Afterword">
        <div className="space-y-12 pt-4 lg:pt-2">
          <FeedbackForm bookId={manifest.bookId} language={manifest.language} />
          {rest && book && <ReadingPlan book={book} language={manifest.language} sample={manifest.sample} />}
        </div>
      </Page>
    </Book>
  );
}

/** After the teaser: the whole story, or the book itself. */
export function TeaserEnd({ manifest, book, to, heads, back }: { manifest: Manifest; book: BookInfo | null; to: string } & Spread) {
  return (
    <Book before={back} after={{ to, label: "The full story" }}>
      <Page head={heads[0]}><div className="pt-2 lg:pt-10"><h2 className="text-2xl font-semibold">That was the teaser</h2><p className="mt-2">The whole story of <span lang={htmlLang(manifest.language)}>{manifest.title}</span> is ready to play.</p><Link to={to} className="btn mt-6">Play the full story</Link></div></Page>
      <Page quietHead head={heads[1]}><div className="pt-4 lg:pt-10">{book && <BookLinks book={book} language={manifest.language} />}</div></Page>
    </Book>
  );
}

/** The cards lie on one pile and all of them are there, so the page keeps its height. The one on top is read. */
function Cards({ manifest: { cards, language, original, sample }, genre }: { manifest: Manifest; genre: string }) {
  const [{ at, moved }, setPlace] = useState<{ at: number; moved: { card: number; how: "leaves" | "returns" } | null }>({ at: 0, moved: null });
  // aria-disabled, not disabled: the keyboard's place isn't lost at the first and last card.
  const step = (by: 1 | -1, label: string) => {
    const none = !cards[at + by];
    // Forward, the top card goes under the pile. Back, it comes out from there again.
    const go = () => { if (!none) setPlace({ at: at + by, moved: by === 1 ? { card: at, how: "leaves" } : { card: at - 1, how: "returns" } }); };
    return <button type="button" aria-disabled={none} onClick={go} className={none ? "link cursor-default text-muted no-underline" : "link"}>{label}</button>;
  };
  return (
    <section aria-labelledby="cards-title" className="cards keep">
      <h2 id="cards-title" className="text-2xl font-semibold">Think it over</h2>
      <p className="mt-2 text-base text-muted">{sample ? "Sample cards" : "Written by AI from the book"}. Each answer is one way to read the story.</p>
      <div className="deck-room">
        <div className="deck" style={{ "--under": cards.length - 1 } as CSSProperties}>
          {cards.map((card, i) => (
            <Card key={i} number={`${i + 1} of ${cards.length}`} card={card} language={language} original={original} genre={genre}
              depth={(i - at + cards.length) % cards.length} moves={moved?.card === i ? moved.how : undefined} />
          ))}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between">
        {step(-1, "Previous")}
        <p aria-live="polite" className="font-sans text-base text-muted tabular-nums">Card {at + 1} of {cards.length}</p>
        {step(1, "Next")}
      </div>
      <label key={at} className="mt-4 block">
        <span className="text-sm text-muted">Your own answer. Only you see it, and it isn't saved.</span>
        <textarea rows={2} className="field on-lines mt-1" />
      </label>
    </section>
  );
}

/** A thick ruled card with the question on one side and an answer on the other. depth: how many cards lie on it. */
function Card({ number, card, language, original, genre, depth, moves }: { number: string; card: Flashcard; language: string; original: string; genre: string; depth: number; moves?: "leaves" | "returns" }) {
  const [flipped, setFlipped] = useState<boolean>(); // undefined until it is turned for the first time
  const below = depth > 0, lang = htmlLang(language);
  useEffect(() => { if (below) { const t = setTimeout(() => setFlipped(undefined), 600); return () => clearTimeout(t); } }, [below]); // under the pile it lies with the question up again
  const head = (side: string) => <span className="flex justify-between gap-4 border-b-2 border-ribbon px-4 py-2 font-sans text-sm text-muted"><span>{side}</span><span className="tabular-nums">{number}</span></span>;
  const turn = (label: string) => <span className="flex min-h-7 items-end justify-between gap-4 px-4 pb-4 font-sans text-base text-cover"><span className="underline decoration-1 underline-offset-4">{label}</span><Ornament genre={genre} /></span>;
  // A long answer scrolls on its card: by the wheel or a finger, and by the arrow keys.
  const scroll = (e: KeyboardEvent<HTMLElement>) => {
    const text = e.currentTarget.querySelector(".card-face[aria-hidden='false'] .card-text"), by = { ArrowDown: 48, ArrowUp: -48 }[e.key];
    if (text && by && text.scrollHeight > text.clientHeight) { e.preventDefault(); text.scrollBy(0, by); }
  };
  return (
    <button type="button" inert={below} onKeyDown={scroll} onClick={() => setFlipped(!flipped)} className="card" data-moves={moves} style={{ "--depth": depth, "--aside": below ? [0, 1, -1, 0.6][depth % 4] : 0 } as CSSProperties}>
      <span className="slab" data-flipped={flipped}>
        <i className="card-edge is-left" /><i className="card-edge is-right" />
        <span aria-hidden={!!flipped} className="card-face">
          {head("Question")}
          <span className="card-text flex grow flex-col p-4"><span lang={lang} className="card-lines block grow text-xl low:min-h-[3lh]">{card.question}</span></span>
          {turn("Turn over for one answer")}
        </span>
        <span aria-hidden={!flipped} className="card-face card-back">
          {head("One answer")}
          <span className="card-text block grow p-4">
            <span lang={lang} className="block text-xl font-semibold">{card.answer}</span>
            <span lang={lang} className="mt-2 block">{card.reasoning}</span>
            <span className="mt-4 block border-t border-gold pt-4 font-sans text-sm text-muted">From the book</span>
            <span lang={htmlLang(original)} className="mt-1 block">{card.quote}</span>
            {card.quoteTranslated && <span className="mt-2 block text-base text-muted"><span className="font-sans text-sm">Our translation:</span> <span lang={lang}>{card.quoteTranslated}</span></span>}
          </span>
          {turn("Back to the question")}
        </span>
      </span>
    </button>
  );
}

const WANTS = [["yes", "Yes"], ["maybe", "Maybe"], ["no", "No"]] as const;

function FeedbackForm({ bookId, language }: { bookId: string; language: string }) {
  const url = `/api/stories/${encodeURIComponent(bookId)}/${encodeURIComponent(language)}/feedback`;
  const [state, retry] = useApi<{ feedback: Feedback | null }>(url);
  return (
    <section aria-labelledby="feedback-title">
      <h2 id="feedback-title" className="text-2xl font-semibold">How was it?</h2>
      {state.kind === "loading" && <div className="mt-4"><Ruled label="Loading your feedback" /></div>}
      {(state.kind === "error" || state.kind === "missing") && <div className="mt-4"><LoadError what="your feedback" drawing={<LampOut />} retry={retry} /></div>}
      {state.kind === "ready" && <div className="mt-4"><Slip long title="Reader's slip" end="Optional, no sign-in"><Form url={url} saved={state.data.feedback} /></Slip></div>}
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
    <form className="space-y-6 lg:space-y-5 low:space-y-3" onSubmit={e => { e.preventDefault(); void send(); }}>
      <fieldset className="lg:flex lg:items-center lg:justify-between">
        <legend className="lg:float-left">Rate the story</legend>
        <div className="mt-1 -ml-1.5 flex lg:mt-0">
          {[1, 2, 3, 4, 5].map(n => (
            <label key={n} className="grid size-12 cursor-pointer place-items-center has-focus-visible:outline-3 has-focus-visible:outline-cover">
              <input type="radio" name="stars" checked={stars === n} onChange={() => edit(setStars)(n)} className="sr-only" aria-label={n === 1 ? "1 star" : `${n} stars`} />
              <svg viewBox="0 0 24 24" className={`size-9 ${stars !== null && n <= stars ? "fill-ribbon stroke-ribbon" : "fill-none stroke-muted"}`} strokeWidth="1.5" strokeLinejoin="round" aria-hidden><path d="M12 3L14.8 8.9L21.2 9.7L16.5 14.1L17.7 20.5L12 17.4L6.3 20.5L7.5 14.1L2.8 9.7L9.2 8.9Z" /></svg>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Did this make you want to read the book?</legend>
        <div className="mt-2 flex gap-2">
          {WANTS.map(([value, label]) => (
            <label key={value} className="choice"><input type="radio" name="wants" checked={wants === value} onChange={() => edit(setWants)(value)} className="sr-only" />{label}</label>
          ))}
        </div>
      </fieldset>
      <div>
      <label className="block">Anything to add?
        <textarea value={comment} maxLength={COMMENT_LIMIT} onChange={e => edit(setComment)(e.target.value)} rows={2} className="field on-lines mt-2" />
        {comment.length >= 400 && <span className="mt-1 block font-sans text-sm tabular-nums text-muted">{COMMENT_LIMIT - comment.length} characters left</span>}
      </label>
      <Speak url={url.replace(/feedback$/, "dictate")} onText={add} />
      </div>
      <div>
        <button disabled={empty || status === "busy"} className="btn">{sent ? "Update feedback" : "Send feedback"}</button>
        <p role="status" className="mt-2 text-base empty:mt-0">
          {status === "saved" && "Thank you. You can come back and change this on this device."}
          {problem}
        </p>
      </div>
    </form>
  );
}

/** Counting must never hold up the link, so nothing waits for this. */
export const countClick = (bookId: string, language: string, target: Target) => void sendToServer("POST", `/api/books/${encodeURIComponent(bookId)}/clicks`, { target, language }, { quiet: true });

export function BookLinks({ book, language }: { book: BookInfo; language: string }) {
  const links = bookLinks(book, language);
  const count = (target: Target) => countClick(book.id, language, target);
  const link = (target: Target, label: string, style: string) => (
    <a href={links[target]} target="_blank" rel="noopener noreferrer" onClick={() => count(target)} onAuxClick={e => { if (e.button === 1) count(target); }}
      className={style}>{label}</a>
  );
  return (
    <section aria-labelledby="read-title" className="keep">
      <div className="flex items-center gap-5">
        <SmallCover book={book} />
        <div><h3 id="read-title" className={heading}>Get this book</h3><p className="mt-1 text-base">{book.title} by {book.author.name}. Links open in a new tab.</p></div>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {link("amazon", "Find it on Amazon", "btn px-3")}
        {link("flipkart", "Find it on Flipkart", "btn px-3")}
        {link("free", `Read free in ${languageName(originalStoryLanguage(book.originalLanguage))}`, "btn-quiet sm:col-span-2")}
      </div>
    </section>
  );
}
