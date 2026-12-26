import { useCallback, useEffect, useRef, useState } from "react";

/** Plays one recording at a time and says how loud it is, for the author's mouth. */
export function useVoice() {
  const [playing, setPlaying] = useState<number | null>(null);
  const level = useRef(0), sound = useRef<{ el: HTMLAudioElement; context: AudioContext; analyser: AnalyserNode } | null>(null), blobs = useRef(new Map<number, string>()), wanted = useRef<number | null>(null);
  const stop = useCallback(() => { wanted.current = null; sound.current?.el.pause(); setPlaying(null); }, []);
  useEffect(() => {
    const kept = blobs.current;
    return () => { wanted.current = null; sound.current?.el.pause(); void sound.current?.context.close(); sound.current = null; for (const url of kept.values()) URL.revokeObjectURL(url); kept.clear(); };
  }, []);
  useEffect(() => {
    if (playing === null) { level.current = 0; return; }
    let frame = 0;
    const samples = new Uint8Array(512), tick = () => {
      sound.current?.analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const v of samples) sum += ((v - 128) / 128) ** 2;
      level.current += (Math.min(1, Math.sqrt(sum / samples.length) * 7) - level.current) * 0.4;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);
  /** Call this in the tap itself: browsers allow sound only then. address fetches the recording's address, or a reason why there is none. */
  const play = useCallback(async (id: number, address: () => Promise<{ audio: string } | string>): Promise<string | null> => {
    if (!sound.current) {
      const el = new Audio(), context = new AudioContext(), analyser = context.createAnalyser();
      analyser.fftSize = 512;
      context.createMediaElementSource(el).connect(analyser).connect(context.destination);
      el.addEventListener("ended", stop);
      sound.current = { el, context, analyser };
    }
    const { el, context } = sound.current;
    el.pause(); setPlaying(null); wanted.current = id;
    void context.resume();
    try {
      let url = blobs.current.get(id);
      if (!url) {
        const got = await address();
        if (typeof got === "string") return got;
        const r = await fetch(got.audio);
        if (!r.ok) throw new Error(String(r.status));
        blobs.current.set(id, url = URL.createObjectURL(await r.blob()));
      }
      if (wanted.current !== id) return null; // stopped, or another one was asked for
      el.src = url;
      await el.play();
      setPlaying(id);
      return null;
    } catch { return wanted.current === id ? "We couldn't play that. Please try again." : null; }
  }, [stop]);
  return { playing, level, play, stop };
}
