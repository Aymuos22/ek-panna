import { LIMITS } from "../config.ts";
import type { Word } from "../providers/types.ts";
import { extra } from "./compare.ts";
import type { RunUnit } from "./jobs.ts";
import type { StoredMedia, Studio } from "./studio.ts";
import { type Subtitle, heardSubtitles, subtitles } from "./text.ts";

/** Saaras hears at most 30 seconds, so a recording is heard in equal parts. */
export const partsOf = (durationMs: number) => Math.max(1, Math.ceil(durationMs / (LIMITS.listenSeconds * 1_000)));

/** Times the subtitles of a story by listening to its recordings. If that fails they are timed by length, as before. */
export function subtitler(studio: Studio, run: RunUnit, language: string) {
  const listening = extra("listen");
  return async (name: string, narration: string, audio: StoredMedia): Promise<Subtitle[]> => {
    const durationMs = audio.durationMs!, parts = partsOf(durationMs), at = (i: number) => Math.round((i * durationMs) / parts);
    const heard = await listening(async () => {
      const words: Word[] = [];
      for (let i = 0; i < parts; i++) words.push(...(await run(`listen:${name}:${i + 1}`, () => studio.listen(audio, narration, language, at(i), at(i + 1)))));
      return words;
    });
    return (heard && heardSubtitles(narration, durationMs, heard)) ?? subtitles(narration, durationMs);
  };
}
