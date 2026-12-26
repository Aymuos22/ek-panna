import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ManifestScene } from "../shared/api.ts";

export type Player = {
  index: number; positionMs: number; totalMs: number; sceneMs: number;
  playing: boolean; ended: boolean; failed: boolean;
  /** Loudness from 0 to 1, updated every frame without re-rendering. */
  level: RefObject<number>;
  toggle(): void; seek(ms: number): void; retry(): void;
  starts: number[];
};

/** Plays scene audio as one timeline. Audio is fetched whole, so seeking needs no server range support. soon: whether the first of it may be fetched before anyone presses play. */
export function usePlayer(scenes: ManifestScene[], first = 0, soon = true): Player {
  const starts = useMemo(() => { let at = 0; return scenes.map(x => (at += x.durationMs) - x.durationMs); }, [scenes]);
  const totalMs = scenes.reduce((n, x) => n + x.durationMs, 0);
  const [index, setIndex] = useState(first);
  const [sceneMs, setSceneMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [failed, setFailed] = useState(false);
  const level = useRef(0);
  const at = useRef({ index: first, wanted: false, offsetMs: 0, load: 0, loaded: -1 });
  const audio = useRef<HTMLAudioElement | null>(null);
  const graph = useRef<{ context: AudioContext; analyser: AnalyserNode } | null>(null);
  const blobs = useRef(new Map<string, Promise<string>>());

  const fetchScene = useCallback((i: number) => {
    const key = scenes[i]?.audio;
    if (!key) return undefined;
    let url = blobs.current.get(key);
    if (!url) {
      url = fetch(`/api/files/${key}`).then(r => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).then(URL.createObjectURL);
      url.catch(() => blobs.current.delete(key));
      blobs.current.set(key, url);
    }
    return url;
  }, [scenes]);

  const open = useCallback(async (i: number, offsetMs: number) => {
    const el = audio.current;
    if (!el) return;
    const load = ++at.current.load;
    at.current.index = i;
    at.current.offsetMs = offsetMs;
    setIndex(i); setSceneMs(offsetMs); setEnded(false); setFailed(false);
    try {
      if (at.current.loaded !== i) {
        el.pause();
        const url = await fetchScene(i)!;
        if (load !== at.current.load) return; // a newer seek won
        el.src = url;
        at.current.loaded = i;
      }
      el.currentTime = offsetMs / 1000;
      if (at.current.wanted) await el.play();
      fetchScene(i + 1)?.catch(() => {}); // warm up the next scene
    } catch (e) {
      if (load !== at.current.load || (e as Error).name === "AbortError") return;
      at.current.wanted = false;
      setPlaying(false); setFailed(true);
    }
  }, [fetchScene]);

  useEffect(() => {
    const el = new Audio();
    audio.current = el;
    const urls = blobs.current;
    const onEnded = () => {
      const next = at.current.index + 1;
      if (next < scenes.length) return void open(next, 0);
      at.current.wanted = false;
      setSceneMs(scenes[at.current.index]!.durationMs);
      setPlaying(false); setEnded(true);
    };
    // The phone or a headset can pause us from outside.
    const onPause = () => { if (!el.ended && at.current.loaded === at.current.index && at.current.wanted) { at.current.wanted = false; setPlaying(false); } };
    el.addEventListener("ended", onEnded);
    el.addEventListener("pause", onPause);
    at.current = { index: first, wanted: false, offsetMs: 0, load: at.current.load + 1, loaded: -1 };
    return () => {
      at.current.load++; at.current.wanted = false;
      el.removeEventListener("ended", onEnded);
      el.removeEventListener("pause", onPause);
      el.pause();
      void graph.current?.context.close();
      graph.current = null; audio.current = null;
      for (const url of urls.values()) url.then(URL.revokeObjectURL, () => {});
      urls.clear();
    };
  }, [scenes, first, open, fetchScene]);
  useEffect(() => { if (soon) fetchScene(at.current.index)?.catch(() => {}); }, [scenes, soon, fetchScene]);

  useEffect(() => {
    if (!playing) { level.current = 0; return; }
    let frame = 0, last = 0;
    const samples = new Uint8Array(512);
    const tick = (now: number) => {
      const el = audio.current, a = graph.current?.analyser;
      if (a) {
        a.getByteTimeDomainData(samples);
        let sum = 0;
        for (const v of samples) sum += ((v - 128) / 128) ** 2;
        const loud = Math.min(1, Math.sqrt(sum / samples.length) * 7);
        level.current += (loud - level.current) * 0.4;
      }
      if (el && at.current.loaded === at.current.index && now - last > 90) { last = now; setSceneMs(el.currentTime * 1000); }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const start = useCallback((i: number, offsetMs: number) => {
    const el = audio.current;
    if (!el) return;
    if (!graph.current) { // browsers allow this only after a tap
      const context = new AudioContext(), analyser = context.createAnalyser();
      analyser.fftSize = 512;
      context.createMediaElementSource(el).connect(analyser).connect(context.destination);
      graph.current = { context, analyser };
    }
    void graph.current.context.resume();
    at.current.wanted = true;
    setPlaying(true);
    void open(i, offsetMs);
  }, [open]);

  const toggle = useCallback(() => {
    const el = audio.current;
    if (!el) return;
    if (at.current.wanted) {
      at.current.wanted = false;
      at.current.offsetMs = at.current.loaded === at.current.index ? el.currentTime * 1000 : at.current.offsetMs;
      el.pause();
      setPlaying(false);
    } else if (ended) start(0, 0);
    else start(at.current.index, at.current.loaded === at.current.index ? el.currentTime * 1000 : at.current.offsetMs);
  }, [ended, start]);

  const seek = useCallback((ms: number) => {
    const target = Math.max(0, Math.min(ms, totalMs - 1));
    let i = starts.findLastIndex(s => s <= target);
    if (i < 0) i = 0;
    void open(i, target - starts[i]!);
  }, [open, starts, totalMs]);

  return {
    index, sceneMs, totalMs, starts, playing, ended, failed, level, toggle, seek,
    positionMs: Math.min(totalMs, (starts[index] ?? 0) + sceneMs),
    retry: () => start(at.current.index, at.current.offsetMs),
  };
}
