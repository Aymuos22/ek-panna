import { useEffect, useRef, useState } from "react";
import { SPOKEN_SECONDS } from "../shared/voice.ts";
import { canRecord, closeMic, openMic } from "./mic.ts";
import { send } from "./send.ts";

const TYPES = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];
const quiet = "link";

/** Speaking instead of typing. The text goes to onText, for the person to check before they send it. */
export function Speak({ url, onText, brief = false }: { url: string; onText: (text: string) => boolean; /** The small print only while it matters. */ brief?: boolean }) {
  const [state, setState] = useState<"idle" | "asking" | "recording" | "writing">("idle");
  const [left, setLeft] = useState(SPOKEN_SECONDS);
  const [note, setNote] = useState("");
  const recorder = useRef<MediaRecorder | null>(null), keep = useRef(true), gone = useRef(false);
  const latest = useRef(onText);
  latest.current = onText; // the comment may change while the words are on their way
  useEffect(() => {
    gone.current = false;
    return () => { gone.current = true; keep.current = false; if (recorder.current?.state === "recording") recorder.current.stop(); };
  }, []);
  useEffect(() => {
    if (state !== "recording") return;
    const end = Date.now() + SPOKEN_SECONDS * 1_000;
    const timer = setInterval(() => {
      const seconds = Math.ceil((end - Date.now()) / 1_000);
      setLeft(Math.max(0, seconds));
      if (seconds <= 0) finish(true);
    }, 200);
    return () => clearInterval(timer);
  }, [state]);

  const finish = (use: boolean) => { keep.current = use; if (recorder.current?.state === "recording") recorder.current.stop(); };
  const start = async () => {
    setState("asking"); setNote("");
    const mic = await openMic();
    if (typeof mic === "string") { setState("idle"); return setNote(mic); }
    if (gone.current) return closeMic(mic);
    const parts: Blob[] = [];
    try {
      const r = new MediaRecorder(mic, { mimeType: TYPES.find(t => MediaRecorder.isTypeSupported(t)), audioBitsPerSecond: 32_000 });
      r.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
      r.onstop = () => { closeMic(mic); if (keep.current) void write(new Blob(parts, { type: r.mimeType })); else if (!gone.current) setState("idle"); };
      keep.current = true; recorder.current = r;
      r.start();
      setLeft(SPOKEN_SECONDS); setState("recording");
    } catch { closeMic(mic); setState("idle"); setNote("This browser can't record. Please type instead."); }
  };
  const write = async (audio: Blob) => {
    setState("writing");
    const r = await send<{ text: string }>("POST", url, audio);
    if (gone.current) return;
    setState("idle");
    if (!r.ok) return setNote(r.message);
    if (!r.data.text) return setNote("We didn't hear any words. Please try again.");
    setNote(latest.current(r.data.text) ? "Added. Check the text before you send it." : "Added, but it didn't all fit. Check the text before you send it.");
  };
  if (!canRecord()) return null;
  return (
    <div className="mt-2">
      {state === "recording" ? (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <button type="button" onClick={() => finish(true)} className="btn-danger">Stop and use it</button>
          <button type="button" onClick={() => finish(false)} className={quiet}>Cancel</button>
          <span role="timer" className="font-sans text-base tabular-nums text-muted">Listening, {left} seconds left</span>
        </div>
      ) : (
        <button type="button" onClick={() => void start()} disabled={state !== "idle"} className={`${quiet} disabled:cursor-default disabled:no-underline`}>
          {state === "writing" ? "Writing it down…" : state === "asking" ? "Waiting for the microphone…" : "Speak instead"}
        </button>
      )}
      {(!brief || state !== "idle") && <p className="font-sans text-sm text-muted">Up to {SPOKEN_SECONDS} seconds, in any of our languages. Sarvam's AI writes it down. We don't keep the recording.</p>}
      <p role="status" className={note ? "mt-1 text-base" : "sr-only"}>{note}</p>
    </div>
  );
}
