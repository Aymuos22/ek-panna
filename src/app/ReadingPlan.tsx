import { useEffect, useState } from "react";
import type { Book, PlanAnswer, PlanDay, PlanOptions } from "../shared/api.ts";
import { htmlLang, languageName, originalStoryLanguage } from "../shared/languages.ts";
import { countClick } from "./EndScreen.tsx";
import { send } from "./send.ts";
import { LoadError, useApi } from "./ui.tsx";

const chip = "flex min-h-12 cursor-pointer items-center rounded border border-rule bg-white px-4 has-checked:border-leaf has-checked:bg-leaf has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-leaf";
type Props = { book: Book; language: string; sample: boolean };

/** Divides the real book over the days the reader has. Hidden when there is nothing to offer. */
export function ReadingPlan(props: Props) {
  const url = `/api/stories/${encodeURIComponent(props.book.id)}/${encodeURIComponent(props.language)}/plans`;
  const [state, retry] = useApi<PlanOptions>(url);
  const options = state.kind === "ready" ? state.data.options.filter(o => o.state !== "unavailable") : [];
  if (state.kind === "missing" || (state.kind === "ready" && !options.length)) return null;
  return (
    <section aria-labelledby="plan-title">
      <h2 id="plan-title" className="font-serif text-2xl font-semibold">Read it a little every day</h2>
      {state.kind === "loading" && <div role="status" className="mt-4 h-28 rounded bg-rule motion-safe:animate-pulse"><span className="sr-only">Loading the reading plans</span></div>}
      {state.kind === "error" && <div className="mt-4"><LoadError what="the reading plans" retry={retry} /></div>}
      {state.kind === "ready" && <Picker {...props} url={url} chapters={state.data.chapters} options={options} />}
    </section>
  );
}

function Picker({ url, chapters, options, ...props }: Props & { url: string; chapters: number; options: PlanOptions["options"] }) {
  const [days, setDays] = useState(() => (options.find(o => o.days === 7) ?? options[0]!).days);
  const [shown, setShown] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [round, setRound] = useState(0); // a new try at the same plan
  const make = async () => {
    setBusy(true); setProblem("");
    const r = await send("POST", `${url}/${days}`);
    setBusy(false);
    if (!r.ok) return setProblem(r.message);
    setRound(n => n + 1); setShown(days);
  };
  const ready = options.find(o => o.days === days)!.state !== "can-make";
  return (
    <>
      <p className="mt-1">The book has {chapters} chapters. How many days would you like to take?</p>
      <fieldset className="mt-4">
        <legend className="sr-only">Number of days</legend>
        <div className="flex flex-wrap gap-2">
          {options.map(o => (
            <label key={o.days} className={chip}><input type="radio" name="plan-days" checked={days === o.days} disabled={busy} onChange={() => { setDays(o.days); setProblem(""); setShown(null); }} className="sr-only" />{o.days} days</label>
          ))}
        </div>
      </fieldset>
      {shown === null && <button onClick={ready ? () => setShown(days) : make} disabled={busy} className="mt-4 min-h-12 cursor-pointer rounded bg-leaf px-6 text-white disabled:opacity-70">{busy ? "Starting…" : ready ? "Show the plan" : "Make my plan"}</button>}
      {problem && <p role="alert" className="mt-3">{problem}</p>}
      {shown !== null && <Plan key={`${shown}:${round}`} {...props} url={`${url}/${shown}`} again={() => { setShown(null); void make(); }} />}
    </>
  );
}

/** Asks until the plan is there. The agent works on the server, so leaving is fine. */
function Plan({ url, again, ...props }: Props & { url: string; again: () => void }) {
  const [answer, setAnswer] = useState<PlanAnswer | "offline" | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let timer = 0, over = false;
    const ask = async () => {
      const next = await fetch(url).then(async (r): Promise<PlanAnswer | "offline"> => (r.ok ? r.json() : "offline")).catch(() => "offline" as const);
      if (over) return;
      setAnswer(next);
      if (next !== "offline" && next.state === "making") timer = window.setTimeout(ask, 2_000);
    };
    void ask();
    return () => { over = true; clearTimeout(timer); };
  }, [url, attempt]);
  if (answer === "offline") return <div className="mt-6"><LoadError what="the plan" retry={() => { setAnswer(null); setAttempt(n => n + 1); }} /></div>;
  if (answer?.state === "failed") return (
    <div role="alert" className="mt-6">
      <p>We couldn't make this plan. {answer.canStart ? "Another try may work." : "Try another number of days."}</p>
      {answer.canStart && <button onClick={again} className="mt-4 min-h-12 cursor-pointer rounded bg-leaf px-6 text-white">Try again</button>}
    </div>
  );
  if (answer?.state !== "ready") return (
    <div role="status" className="mt-6">
      <p>Dividing up the chapters. This can take a minute.</p>
      <div className="mt-3 space-y-3 motion-safe:animate-pulse">{[1, 2, 3].map(n => <div key={n} className="h-20 rounded bg-rule" />)}</div>
    </div>
  );
  return <Days days={answer.plan.days} {...props} />;
}

/** 125 minutes is "about 2 hours": the length is a guess, so nothing finer than half an hour. */
const time = (minutes: number) => { const h = Math.round(minutes / 30) / 2; return minutes < 60 ? `${minutes} minutes` : h === 1 ? "1 hour" : `${h} hours`; };

function Days({ days, book, language, sample }: Props & { days: PlanDay[] }) {
  const original = originalStoryLanguage(book.originalLanguage);
  const single = new Set(days.flatMap(d => d.chapters.map(c => c.url))).size === 1;
  const link = (url: string, label: string) => (
    <a href={url} lang={htmlLang(original)} target="_blank" rel="noopener noreferrer" onClick={() => countClick(book.id, language, "free")}
      className="inline-flex min-h-11 items-center font-serif text-lg text-leaf underline underline-offset-2">{label}</a>
  );
  return (
    <div className="mt-6">
      <p role="status" className="text-muted">
        {sample ? "Sample plan. Only the first chapter's text is included, so only its day has a question." : "An AI agent planned the days and wrote the questions from the book's text."}
        {" "}The free chapters are in {languageName(original)} and open in a new tab.
      </p>
      <ol className="mt-3 divide-y divide-rule border-y border-rule">
        {days.map(({ chapters, minutes, question }, i) => {
          const first = chapters[0]!, last = chapters.at(-1)!;
          return (
            <li key={i} className="py-4">
              <h3 className="font-semibold">Day {i + 1}</h3>
              <p className="text-sm text-muted">{chapters.length === 1 ? "1 chapter" : `${chapters.length} chapters`}{minutes !== null && `, about ${time(minutes)}`}</p>
              {chapters.length === 1 || single ? link(first.url, chapters.length === 1 ? first.label : `${first.label} – ${last.label}`) : (
                <details>
                  <summary className="min-h-11 cursor-pointer py-2 text-leaf"><span lang={htmlLang(original)} className="font-serif text-lg">{first.label} – {last.label}</span></summary>
                  <ul className="flex flex-wrap gap-x-5">{chapters.map(c => <li key={c.url}>{link(c.url, c.label)}</li>)}</ul>
                </details>
              )}
              {question && <p className="mt-1"><span className="block text-sm text-muted">To think about</span><span lang={htmlLang(language)} className="font-serif text-lg leading-relaxed">{question}</span></p>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
