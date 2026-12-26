import { useEffect, useRef, useState } from "react";
import type { Progress, Step } from "../shared/api.ts";
import { languageName } from "../shared/languages.ts";
import { EmptyBook, LampOut, Shelf } from "./art/ornaments.tsx";
import { InkLine, Ruled } from "./book.tsx";
import { requestStory } from "./LanguagePicker.tsx";
import { NotifyMe, hasAsked } from "./notifications.tsx";
import { PROMISE } from "./RequestBook.tsx";
import { Link, LoadError } from "./ui.tsx";

const STEPS: Record<Step, string> = {
  waiting: "Getting started", reading: "Reading the book", writing: "Writing the script", checking: "Waiting for a person to check the text", drawing: "Drawing the pictures",
  translating: "Translating the story", cards: "Writing the flashcards", recording: "Recording the narration", finishing: "Putting it together",
};
const EVERY_MS = 2_000, WHILE_PAUSED_MS = 60_000;

/** Shown while a story isn't playable. The work happens on the server, so leaving this page is fine. */
export function Making({ book, language, onReady }: { book: string; language: string; onReady: () => void }) {
  const [progress, setProgress] = useState<Progress | "missing" | "offline" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [start, setStart] = useState<{ busy?: boolean; problem?: string }>({});
  const ready = useRef(onReady);
  ready.current = onReady;

  useEffect(() => {
    let timer = 0, over = false;
    const again = (ms: number) => { if (!over) timer = window.setTimeout(ask, ms); };
    const ask = async () => {
      const r = await fetch(`/api/stories/${encodeURIComponent(book)}/${encodeURIComponent(language)}/progress`).catch(() => null);
      const next = r?.ok ? ((await r.json()) as Progress) : r?.status === 404 ? "missing" : "offline";
      if (over) return;
      setProgress(next);
      if (next === "offline") return again(EVERY_MS * 3); // the server keeps working, so keep asking
      if (next === "missing") return;
      if (next.state === "ready") timer = window.setTimeout(() => ready.current(), 600);
      else if (next.state === "making") again(next.resumesAt || next.step === "checking" ? WHILE_PAUSED_MS : EVERY_MS);
    };
    void ask();
    return () => { over = true; clearTimeout(timer); };
  }, [book, language, attempt]);

  const name = languageName(language);
  if (progress === null) return <><h1 className="sr-only">The story</h1><Ruled lines={3} label="Checking this story" /></>;
  if (progress === "missing") return <div className="drawing-alone mt-4"><Shelf /><h1 className="mt-4 text-2xl font-semibold">We don't have that story</h1><p className="mt-2">The address may be wrong, or the book was taken out.</p><Link to="/" className="btn mt-4">See the contents</Link></div>;
  if (progress === "offline") return <div><h1 className="sr-only">The story</h1><LoadError what="the progress" drawing={<LampOut />} retry={() => setAttempt(n => n + 1)} /></div>;

  const begin = async () => {
    setStart({ busy: true });
    const r = await requestStory(book, language);
    setStart(r.ok ? {} : { problem: r.message });
    if (r.ok) setAttempt(n => n + 1);
  };
  const button = (label: string) => (
    <>
      <button onClick={begin} disabled={start.busy} className="btn mt-5">{label}</button>
      {start.problem && <p role="alert" className="mt-3">{start.problem}</p>}
    </>
  );
  const { state, step, percent, original, resumesAt, reason, canStart } = progress;
  const heading = (text: string) => <><div className="drawing-alone mt-4"><EmptyBook /></div><h1 className="mt-4 font-serif text-2xl font-semibold">{text}</h1></>;

  if (state === "unavailable") return <div>{heading(`${name} isn't available yet`)}<p className="mt-2">Choose another language to listen now.</p></div>;
  if (state === "can-make") return <div>{heading(`Not made in ${name} yet`)}<p className="mt-2">Start it now and listen when it's done.</p>{canStart && button(`Make it in ${name}`)}</div>;
  if (state === "failed") {
    return (
      <div>
        {heading(`The ${name} version stopped`)}
        <p role="alert" className="mt-2">{reason}{canStart ? " Trying again picks up where it left off." : ""}</p>
        {canStart && button("Try again")}
      </div>
    );
  }
  return (
    <div>
      {heading(`Making the ${name} version`)}
      {original && <p className="mt-2">The {languageName(original)} original comes first. Then we'll translate it.</p>}
      <p role="status" className="mt-6">{state === "ready" ? STEPS.finishing : STEPS[step]}</p>
      <div className="mt-2"><InkLine percent={percent} label={`Progress of the ${original ? languageName(original) : name} version`} /></div>
      <p className="mt-1 text-sm tabular-nums text-muted">{percent}%</p>
      {resumesAt
        ? <p className="mt-5">Today's limit is used up. Work continues by itself after {new Date(resumesAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.</p>
        : <p className="mt-5">{hasAsked() ? PROMISE : "You can leave this page. The work carries on, and this link will open the story when it's done."}</p>}
      {hasAsked() && <NotifyMe />}
    </div>
  );
}
