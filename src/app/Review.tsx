import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { DraftChange, DraftScene, Flashcard, Part, Review, ReviewItem } from "../shared/api.ts";
import { htmlLang, languageName } from "../shared/languages.ts";
import { AdminPage, adminSend } from "./AdminPage.tsx";
import type { Answer } from "./send.ts";
import { Link } from "./ui.tsx";

const main = "min-h-11 cursor-pointer rounded bg-leaf px-5 text-white disabled:cursor-default disabled:opacity-50";
const quiet = "min-h-11 cursor-pointer rounded border border-leaf px-4 text-leaf disabled:cursor-default disabled:opacity-50";
const field = "mt-1 block w-full rounded border border-rule bg-white px-3 py-2";
const CHARS_PER_MINUTE = 900; // measured on the trial recordings

export function Reviews() {
  return (
    <AdminPage<{ reviews: ReviewItem[] }> title="Texts to approve" url="/api/admin/reviews" what="the texts">
      {({ reviews }) => reviews.length === 0
        ? <p className="mt-6">Nothing is waiting. A story shows up here once its text is written.</p>
        : (
          <ul className="mt-6 divide-y divide-rule border-y border-rule">
            {reviews.map(r => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-6 py-3">
                <p><span className="font-serif text-xl font-semibold">{r.book}</span> in {languageName(r.language)}</p>
                {r.state === "waiting"
                  ? <Link to={`/review/${r.id}`} className="inline-flex min-h-11 items-center text-leaf underline underline-offset-2">Check the text</Link>
                  : <Link to={`/review/${r.id}`} className="inline-flex min-h-11 items-center text-muted underline underline-offset-2">Approved</Link>}
              </li>
            ))}
          </ul>
        )}
    </AdminPage>
  );
}

export function ReviewPage({ id }: { id: string }) {
  return <AdminPage<Review> title="Check the text" url={`/api/admin/reviews/${encodeURIComponent(id)}`} what="the text">{r => <Editor first={r} />}</AdminPage>;
}

type Save = (change: DraftChange) => Promise<Answer<Review>>;
function Editor({ first }: { first: Review }) {
  const [review, setReview] = useState(first);
  const [unsaved, setUnsaved] = useState<Record<string, boolean>>({});
  const [approving, setApproving] = useState<{ sure?: boolean; busy?: boolean; problem?: string }>({});
  const version = useRef(first.version), queue = useRef<Promise<unknown>>(Promise.resolve());
  const { draft, language, state } = review, url = `/api/admin/reviews/${encodeURIComponent(review.id)}`, locked = state === "approved";
  const mark = (key: string) => (on: boolean) => setUnsaved(old => (!!old[key] === on ? old : { ...old, [key]: on }));
  const dirty = Object.values(unsaved).some(Boolean);
  // One change at a time, so that each is made to the version the one before it left.
  const update = (ask: () => Promise<Answer<Review>>) => {
    const next = queue.current.then(async () => {
      const r = await ask();
      if (r.ok) { version.current = r.data.version; setReview(r.data); setApproving({}); }
      return r;
    });
    queue.current = next;
    return next;
  };
  const save: Save = change => update(() => adminSend<Review>("PUT", url, { version: version.current, change }));
  const compare = (position: number) => update(() => adminSend<Review>("POST", `${url}/compare`, { version: version.current, part: "story", position }));
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);

  const approve = async () => {
    setApproving({ sure: true, busy: true });
    const r = await adminSend("POST", `${url}/approve`, { version: version.current });
    if (!r.ok) return setApproving({ problem: r.message });
    setReview({ ...review, state: "approved" });
  };
  const flagged = [...draft.parts.story, ...draft.parts.teaser].filter(x => x.problems.length || x.flags?.length).length;
  const cost = `₹${review.voiceInr.toFixed(2)}`;
  return (
    <>
      <p className="mt-2 text-lg">{review.book} by {review.author}, in {languageName(language)}</p>
      {locked
        ? <p role="status" className="mt-4 rounded bg-leaf px-4 py-3 text-white">Approved. The pictures and the voice are being made from this text. <Link to={`/listen/${review.bookId}/${language}`} className="underline underline-offset-2">Open the story</Link></p>
        : <p className="mt-3 max-w-prose">{review.canRewrite
          ? "The computer often mixes up who said or did something. Compare each scene with the book's own words beside it, and correct what's wrong."
          : `Compare each scene with the ${languageName(review.original)} text beside it, and correct what's wrong.`} Nothing is drawn or recorded until you approve.</p>}
      <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2">
        <Fact name="Length" value={`about ${Math.max(1, Math.round(review.chars / CHARS_PER_MINUTE))} min`} />
        <Fact name="Characters" value={`${review.chars.toLocaleString("en-IN")} of ${review.maxChars.toLocaleString("en-IN")}`} />
        <Fact name={review.sample ? "A real voice would cost" : "Voice will cost"} value={cost} />
        <Fact name="Scenes to look at closely" value={String(flagged)} />
      </dl>

      <TitleBox title={draft.title} original={draft.originalTitle} language={language} originalLanguage={review.original} locked={locked} save={save} mark={mark("title")} />
      {(["story", "teaser"] as const).map(part => (
        <section key={part} aria-labelledby={`part-${part}`}>
          <h2 id={`part-${part}`} className="mt-10 font-serif text-2xl font-semibold">{part === "story" ? "The story" : "The teaser"}</h2>
          <ol>
            {draft.parts[part].map((x, i) => (
              <li key={i} className="border-b border-rule py-6">
                <Scene part={part} position={i + 1} scene={x} review={review} locked={locked} version={version} url={url} save={save} compare={compare} mark={mark(`${part}${i}`)} />
              </li>
            ))}
          </ol>
        </section>
      ))}
      <h2 className="mt-10 font-serif text-2xl font-semibold">Flashcards</h2>
      {!draft.cards.length && <p className="mt-2">This story has no flashcards.</p>}
      <ul>
        {draft.cards.map((c, i) => ({ c, i, key: `card:${c.quote}:${draft.cards.slice(0, i).filter(o => o.quote === c.quote).length}` })).map(({ c, i, key }) => (
          <li key={key} className="border-b border-rule py-6">
            <Card card={c} position={i + 1} language={language} original={review.original} locked={locked} save={save} mark={mark(key)} />
          </li>
        ))}
      </ul>

      {!locked && (
        <div className="mt-8 rounded border border-leaf bg-white p-5">
          <h2 className="font-serif text-2xl font-semibold">Approve this text</h2>
          <p className="mt-1">{review.sample ? "This is a sample story, so it costs nothing." : `Recording the voice uses up to ${cost} of your Sarvam credits.`} You can't change the text afterwards.</p>
          {review.blockers.map(b => <p key={b} className="mt-2 text-brick">{b}</p>)}
          {dirty && <p className="mt-2">Save or undo your changes first.</p>}
          {approving.problem && <p role="alert" className="mt-2 text-brick">{approving.problem}</p>}
          {approving.sure
            ? <div className="mt-4 flex flex-wrap gap-3"><button autoFocus disabled={approving.busy || dirty} onClick={approve} className={main}>{approving.busy ? "Approving…" : review.sample ? "Yes, approve" : `Yes, spend up to ${cost}`}</button><button disabled={approving.busy} onClick={() => setApproving({})} className={quiet}>Not yet</button></div>
            : <button disabled={dirty || review.blockers.length > 0} onClick={() => setApproving({ sure: true })} className={`mt-4 ${main}`}>Approve the text</button>}
        </div>
      )}
    </>
  );
}

const Fact = ({ name, value }: { name: string; value: string }) => <div><dt className="text-sm text-muted">{name}</dt><dd className="text-lg tabular-nums">{value}</dd></div>;

/** Save and undo, with what went wrong. */
function Buttons({ changed, busy, problem, onSave, onUndo, children }: { changed: boolean; busy: boolean; problem: string | null; onSave: () => void; onUndo: () => void; children?: ReactNode }) {
  return (
    <>
      <div className="mt-3 flex flex-wrap gap-3">
        <button disabled={!changed || busy} onClick={onSave} className={main}>{busy ? "Saving…" : "Save"}</button>
        {changed && <button disabled={busy} onClick={onUndo} className={quiet}>Undo changes</button>}
        {children}
      </div>
      {problem && <p role="alert" className="mt-2 text-brick">{problem}</p>}
    </>
  );
}
/** Text fields that can be saved or put back. */
function useFields<T extends Record<string, string>>(saved: T, mark: (on: boolean) => void) {
  const [edits, setEdits] = useState<Partial<T>>({});
  const [state, setState] = useState<{ busy: boolean; problem: string | null }>({ busy: false, problem: null });
  const values = { ...saved, ...edits }, changed = Object.keys(saved).some(k => values[k] !== saved[k]);
  useEffect(() => { mark(changed); }, [changed]);
  useEffect(() => () => mark(false), []);
  const submit = async (work: () => Promise<Answer<unknown>>) => {
    setState({ busy: true, problem: null });
    const r = await work();
    if (r.ok) setEdits({});
    setState({ busy: false, problem: r.ok ? null : r.message });
  };
  return { values, changed, ...state, submit, set: (k: keyof T) => (v: string) => setEdits(old => ({ ...old, [k]: v })), undo: () => { setEdits({}); setState({ busy: false, problem: null }); } };
}

function TitleBox({ title, original, language, originalLanguage, locked, save, mark }: { title: string; original: string | null; language: string; originalLanguage: string; locked: boolean; save: Save; mark: (on: boolean) => void }) {
  const f = useFields({ title }, mark);
  return (
    <div className="mt-6 max-w-xl">
      <label>Title of the story<input lang={htmlLang(language)} value={f.values.title} maxLength={120} readOnly={locked} onChange={e => f.set("title")(e.target.value)} className={`${field} font-serif text-xl`} /></label>
      {original && <p className="mt-1 text-muted">{languageName(originalLanguage)}: <span lang={htmlLang(originalLanguage)}>{original}</span></p>}
      {!locked && f.changed && <Buttons {...f} onSave={() => f.submit(() => save({ title: f.values.title }))} onUndo={f.undo} />}
    </div>
  );
}

function Scene({ part, position, scene, review, locked, version, url, save, compare, mark }: {
  part: Part; position: number; scene: DraftScene; review: Review; locked: boolean; version: { current: number }; url: string; save: Save; compare: (position: number) => Promise<Answer<Review>>; mark: (on: boolean) => void;
}) {
  const f = useFields({ title: scene.title, narration: scene.narration, ...(scene.visual !== null && { visual: scene.visual }) } as Record<string, string>, mark);
  const [comparing, setComparing] = useState<{ busy?: boolean; problem?: string }>({});
  const [asking, setAsking] = useState<{ open: boolean; note: string; busy: boolean; problem: string | null; found: string[] | null }>({ open: false, note: "", busy: false, problem: null, found: null });
  const { language, original, canRewrite } = review, name = `${part === "story" ? "Scene" : "Teaser"} ${position}`, sourceId = useId();
  const fromBook = part === "story" && canRewrite;
  const rewrite = async () => {
    setAsking(a => ({ ...a, busy: true, problem: null }));
    const r = await adminSend<{ narration: string; problems: string[] }>("POST", `${url}/rewrite`, { version: version.current, part, position, narration: f.values.narration, note: asking.note });
    if (!r.ok) return setAsking(a => ({ ...a, busy: false, problem: r.message }));
    f.set("narration")(r.data.narration);
    setAsking({ open: false, note: "", busy: false, problem: null, found: r.data.problems });
  };
  const problems = f.changed ? asking.found ?? [] : scene.problems, flags = f.changed ? undefined : scene.flags;
  const runCompare = async () => {
    setComparing({ busy: true });
    const r = await compare(position);
    setComparing(r.ok ? {} : { problem: r.message });
  };
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-muted">{name}</h3>
        <label className="mt-1 block">Title<input lang={htmlLang(language)} value={f.values.title} maxLength={120} readOnly={locked} onChange={e => f.set("title")(e.target.value)} className={field} /></label>
        <label className="mt-3 block">What the author says
          <textarea lang={htmlLang(language)} value={f.values.narration} maxLength={2_500} readOnly={locked} onChange={e => f.set("narration")(e.target.value)} className={`${field} field-sizing-content min-h-48 text-lg leading-relaxed`} />
        </label>
        <p className="mt-1 text-sm tabular-nums text-muted">{f.values.narration!.length} characters</p>
        {problems.length > 0 && !locked && <ul aria-label={`Look at this in ${name}`} className="mt-2 list-disc pl-5 text-brick">{problems.map(p => <li key={p}>{p}</li>)}</ul>}
        {part === "story" && !locked && (
          <div className="mt-3" aria-live="polite">
            {flags && flags.length > 0 && <><p className="text-sm font-semibold text-muted">Two other models compared this scene with {fromBook ? "this part of the book" : "the original"}. They are often wrong, so look it up before you change anything.</p>
              <ul aria-label={`Found in ${name}`} className="mt-1 list-disc pl-5 text-brick">{flags.map(x => <li key={x}>{x}</li>)}</ul></>}
            {flags && !flags.length && <p className="text-sm text-muted">Two other models compared this scene with {fromBook ? "this part of the book" : "the original"} and found nothing wrong. They can miss things.</p>}
            {!flags && <button disabled={f.changed || comparing.busy} onClick={runCompare} className={quiet}>{comparing.busy ? "Comparing…" : f.changed ? "Save first to compare it" : `Compare it with the ${fromBook ? "book" : "original"}${review.sample ? "" : " (up to ₹0.35)"}`}</button>}
            {comparing.problem && <p role="alert" className="mt-2 text-brick">{comparing.problem}</p>}
          </div>
        )}
        {scene.visual !== null && <label className="mt-3 block">Picture, in English<textarea lang="en" value={f.values.visual} maxLength={600} readOnly={locked} onChange={e => f.set("visual")(e.target.value)} className={`${field} field-sizing-content`} /></label>}
        {!locked && (
          <Buttons {...f} busy={f.busy} onUndo={() => { f.undo(); setAsking(a => ({ ...a, found: null })); }}
            onSave={() => f.submit(async () => { const r = await save({ part, position, title: f.values.title!, narration: f.values.narration!, ...(scene.visual !== null && { visual: f.values.visual }) }); if (r.ok) setAsking(a => ({ ...a, found: null })); return r; })}>
            {fromBook && !asking.open && <button onClick={() => setAsking(a => ({ ...a, open: true }))} className={quiet}>Ask for a rewrite</button>}
          </Buttons>
        )}
        {asking.open && !locked && (
          <form className="mt-4 rounded border border-rule p-4" onSubmit={e => { e.preventDefault(); void rewrite(); }}>
            <label>What should change?<textarea autoFocus value={asking.note} maxLength={500} rows={2} onChange={e => setAsking(a => ({ ...a, note: e.target.value }))} className={field} /></label>
            <p className="mt-1 text-sm text-muted">For example: Hori returns the cow, he doesn't keep it.{!review.sample && " Costs up to ₹0.10."}</p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button disabled={asking.busy || !asking.note.trim()} className={main}>{asking.busy ? "Writing…" : "Rewrite this scene"}</button>
              <button type="button" disabled={asking.busy} onClick={() => setAsking(a => ({ ...a, open: false, problem: null }))} className={quiet}>Cancel</button>
            </div>
            {asking.problem && <p role="alert" className="mt-2 text-brick">{asking.problem}</p>}
          </form>
        )}
        {asking.found && f.changed && <p role="status" className="mt-2">This is the new version. Save it, or undo to get the old one back.</p>}
      </div>
      <div className="min-w-0">
        <h4 id={sourceId} className="text-sm font-semibold text-muted">{fromBook ? "The book's own words" : part === "teaser" && canRewrite ? "The opening scenes it was written from" : `The ${languageName(original)} version`}</h4>
        <div lang={htmlLang(original)} tabIndex={0} role="group" aria-labelledby={sourceId} className="mt-1 max-h-[34rem] overflow-y-auto border-l-2 border-rule pl-4 leading-relaxed whitespace-pre-line">{scene.source}</div>
        {scene.scanned && <p className="mt-2 text-sm">A computer read this passage from a picture of the page, so some words may be wrong.</p>}
        {scene.notes.length > 0 && (
          <div className="mt-4">
            <p className="text-sm font-semibold text-muted">What happens in between, in the computer's words. Check these in the book if the scene uses them.</p>
            <ul className="mt-1 list-disc pl-5">{scene.notes.map(n => <li key={n}>{n}</li>)}</ul>
          </div>
        )}
      </div>
    </div>
  );
}

function Card({ card, position, language, original, locked, save, mark }: { card: Flashcard; position: number; language: string; original: string; locked: boolean; save: Save; mark: (on: boolean) => void }) {
  const f = useFields({ question: card.question, answer: card.answer, reasoning: card.reasoning, ...(card.quoteTranslated !== null && { quoteTranslated: card.quoteTranslated }) } as Record<string, string>, mark);
  const [removing, setRemoving] = useState(false);
  const box = (key: string, label: string, max: number) => (
    <label className="mt-3 block">{label}<textarea lang={htmlLang(language)} value={f.values[key]} maxLength={max} readOnly={locked} onChange={e => f.set(key)(e.target.value)} className={`${field} field-sizing-content`} /></label>
  );
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-muted">Card {position}</h3>
        {box("question", "Question", 300)}{box("answer", "Answer", 400)}{box("reasoning", "Reasoning", 500)}
        {card.quoteTranslated !== null && box("quoteTranslated", "The book's line, translated", 500)}
        {!locked && (
          <Buttons {...f} onUndo={f.undo} onSave={() => f.submit(() => save({ card: position, question: f.values.question!, answer: f.values.answer!, reasoning: f.values.reasoning!, ...(card.quoteTranslated !== null && { quoteTranslated: f.values.quoteTranslated }) }))}>
            {removing
              ? <><button autoFocus disabled={f.busy} onClick={() => f.submit(() => save({ card: position, remove: true }))} className="min-h-11 cursor-pointer rounded bg-brick px-4 text-white">Yes, remove it</button><button onClick={() => setRemoving(false)} className={quiet}>Keep it</button></>
              : <button onClick={() => setRemoving(true)} className={quiet}>Remove this card</button>}
          </Buttons>
        )}
      </div>
      <div className="min-w-0">
        <h4 className="text-sm font-semibold text-muted">The line from the book</h4>
        <p lang={htmlLang(original)} className="mt-1 border-l-2 border-rule pl-4 leading-relaxed">{card.quote}</p>
      </div>
    </div>
  );
}
