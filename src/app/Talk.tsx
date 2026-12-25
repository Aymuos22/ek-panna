import { useEffect, useRef, useState } from "react";
import type { Book, Manifest, TalkCall, TalkOffer } from "../shared/api.ts";
import { htmlLang, languageName } from "../shared/languages.ts";
import { type Call, type CallState, type Line, liveCall, sampleCall } from "./call.ts";
import { clock } from "./Listen.tsx";
import { closeMic, openMic } from "./mic.ts";
import { send } from "./send.ts";
import { LoadError, useApi } from "./ui.tsx";

type Props = { book: Book; manifest: Manifest };

/** A short spoken conversation with an AI that knows the story. Hidden when there is none for this book. */
export function Talk({ book, manifest }: Props) {
  const url = `/api/stories/${encodeURIComponent(book.id)}/${encodeURIComponent(manifest.language)}/talk`;
  const [state, retry] = useApi<TalkOffer>(url);
  if (state.kind === "loading" || state.kind === "missing") return null; // most books have none, so nothing is promised
  return (
    <section aria-labelledby="talk-title">
      <h2 id="talk-title" className="font-serif text-2xl font-semibold">Talk about this book</h2>
      {state.kind === "error" ? <div className="mt-4"><LoadError what="the conversation" retry={retry} /></div> : <Conversation url={url} minutes={state.data.minutes} book={book} manifest={manifest} />}
    </section>
  );
}

const SAYS: Record<CallState, string> = { connecting: "Connecting…", listening: "Listening to you", speaking: "The AI is speaking", ended: "The conversation has ended.", failed: "The call was cut off. Please try again in a minute." };

function Conversation({ url, minutes, book, manifest }: Props & { url: string; minutes: number }) {
  const [state, setState] = useState<CallState | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [problem, setProblem] = useState("");
  const [muted, setMuted] = useState(false);
  const [left, setLeft] = useState(0);
  const call = useRef<Call | null>(null), gone = useRef(false), stopped = useRef(false), scroller = useRef<HTMLUListElement>(null);
  const { language, sample } = manifest, live = state === "listening" || state === "speaking", busy = live || state === "connecting";
  // Leaving the page hangs up.
  useEffect(() => { gone.current = false; return () => { gone.current = true; call.current?.end(); }; }, []);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight }); }, [lines]);
  useEffect(() => {
    if (!live) return;
    const end = Date.now() + (minutes * 60 - 10) * 1_000; // before the last paid minute is over
    const tick = () => { const ms = end - Date.now(); setLeft(Math.max(0, ms)); if (ms <= 0) call.current?.end(); };
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [live, minutes]);

  const start = async () => {
    setState("connecting"); setProblem(""); setLines([]); setMuted(false); stopped.current = false;
    const fail = (why: string) => { setState(null); setProblem(why); };
    // Before the call is paid for, make sure we can hear them.
    if (!sample) { const mic = navigator.mediaDevices ? await openMic() : "This browser can't make calls."; if (typeof mic === "string") return fail(mic); closeMic(mic); }
    if (gone.current) return;
    if (stopped.current) return setState(null);
    const r = await send<TalkCall>("POST", url);
    if (gone.current) return;
    if (!r.ok) return fail(r.message);
    if (stopped.current) return setState(null);
    const watch = { onState: (s: CallState) => { if (!gone.current) setState(s); }, onLine: (l: Line) => { if (!gone.current) setLines(all => [...all, l]); } };
    const { id, line } = r.data;
    try {
      call.current = line ? await liveCall({ id, line }, languageName(language), { book_title: book.title, author_name: book.author.name }, watch) : sampleCall(manifest.cards, watch);
    } catch { return fail("We couldn't start the call. Check your connection and try again."); }
    if (gone.current || stopped.current) call.current.end();
  };
  const end = () => { stopped.current = true; call.current?.end(); };

  return (
    <>
      <p className="mt-1">Tell an AI what you think of {book.title}, out loud and in {languageName(language)}, for up to {minutes} minutes. It knows the story you just heard. It isn't {book.author.name}.</p>
      <p className="mt-2 text-sm text-muted">{sample ? "This is a sample, made of the cards above. Nobody is listening." : "The call goes to Sarvam, which records it. Please don't share personal details."}</p>
      {busy && (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
          <button onClick={end} className="min-h-12 cursor-pointer rounded bg-brick px-6 text-white">End</button>
          {live && !sample && <button aria-pressed={muted} onClick={() => { call.current?.mute(!muted); setMuted(!muted); }} className="min-h-11 cursor-pointer rounded px-1 text-leaf underline underline-offset-2">{muted ? "Unmute me" : "Mute me"}</button>}
          {live && <span role="timer" className="tabular-nums text-muted">{clock(left)} left</span>}
        </div>
      )}
      <p role="status" className={state ? "mt-4" : "sr-only"}>{state && (muted && state === "listening" ? "You are muted" : SAYS[state])}</p>
      {lines.length > 0 && (
        <ul ref={scroller} tabIndex={0} aria-label="What was said" className="mt-3 max-h-96 space-y-3 overflow-y-auto border-y border-rule py-4">
          {lines.map((l, i) => (
            <li key={i}><span className="block text-sm text-muted">{l.who === "ai" ? "AI" : "You"}</span><span lang={htmlLang(language)} className="font-serif text-lg leading-relaxed">{l.text}</span></li>
          ))}
        </ul>
      )}
      {!busy && <button onClick={() => void start()} className="mt-4 min-h-12 cursor-pointer rounded bg-leaf px-6 text-white">{state ? "Talk again" : "Start talking"}</button>}
      {problem && <p role="alert" className="mt-3">{problem}</p>}
    </>
  );
}
