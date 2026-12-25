import type { Book, ManifestScene, Trailer } from "../shared/api.ts";
import { findLanguage, languageName, originalStoryLanguage } from "../shared/languages.ts";
import { LIMITS, PRICES } from "./config.ts";
import { foreignWords } from "./pipeline/draft.ts";
import { Fatal } from "./pipeline/errors.ts";
import { type StoredMedia, createStudio } from "./pipeline/studio.ts";
import type { Subtitle } from "./pipeline/text.ts";
import { audioMs, cutAudio, joinAudio } from "./providers/mp3.ts";
import { createProviders } from "./providers/index.ts";
import { isSample, readManifest } from "./stories.ts";
import { R2FileStore } from "./storage.ts";
import type { Gender } from "./voices.ts";

/** Sentences of one teaser scene, from the first to the last, counted from 0. */
export type Clip = { scene: number; from: number; to: number };
type Data = Pick<Trailer, "durationMs" | "subtitles" | "pictures"> & { audio: StoredMedia };
type Row = { status: "making" | "check" | "ready" | "failed"; job: string | null; data: string; problems: string; attempts: number };

/** The teaser's opening, and the question it ends on. */
export function chooseClips(scenes: ManifestScene[], maxMs = LIMITS.trailerMs): Clip[] {
  const last = scenes.length - 1, lines = scenes[last]!.subtitles, end = lines.length - 1, long = (s: Subtitle) => s.endMs - s.startMs;
  let left = maxMs - long(lines[end]!), to = -1;
  const first = scenes[0]!.subtitles, most = last === 0 ? end : first.length;
  while (to + 1 < most && long(first[to + 1]!) <= left) left -= long(first[++to]!);
  const hook = { scene: last, from: end, to: end };
  return to < 0 ? [hook] : last === 0 && to === end - 1 ? [{ scene: 0, from: 0, to: end }] : [{ scene: 0, from: 0, to }, hook];
}

/** The clips as times in their recordings, with the subtitles and pictures moved to where they are in the trailer. */
export function layOut(scenes: ManifestScene[], clips: Clip[]) {
  if (!clips.length) throw new Fatal("A trailer needs at least one clip");
  const cuts: { audio: string; fromMs: number; toMs: number }[] = [], subtitles: Subtitle[] = [], pictures: Trailer["pictures"] = [];
  let at = 0;
  for (const { scene, from, to } of clips) {
    const s = scenes[scene], lines = s && Number.isInteger(from) && Number.isInteger(to) && from >= 0 && from <= to ? s.subtitles.slice(from, to + 1) : [];
    if (!s || lines.length !== to - from + 1) throw new Fatal(`The teaser has no sentences ${from} to ${to} in scene ${scene}`);
    const fromMs = lines[0]!.startMs, toMs = lines.at(-1)!.endMs;
    cuts.push({ audio: s.audio, fromMs, toMs });
    for (const l of lines) subtitles.push({ text: l.text, startMs: l.startMs - fromMs + at, endMs: l.endMs - fromMs + at });
    if (pictures.at(-1)?.image !== s.image) pictures.push({ image: s.image, startMs: at });
    at += toMs - fromMs;
  }
  if (at > LIMITS.trailerMs + 500) throw new Fatal(`These clips play for ${Math.round(at / 1000)} seconds. The limit is ${LIMITS.trailerMs / 1000}`);
  return { cuts, subtitles, pictures, durationMs: at };
}

/** Reads an SRT file. The times are Sarvam's, so they are held to the recording. */
export function readSrt(srt: string, durationMs: number): Subtitle[] {
  const ms = (t: string) => { const [, h, m, s, f] = /(\d+):(\d\d):(\d\d)[,.](\d{1,3})/.exec(t)!; return Math.min(durationMs, ((+h! * 60 + +m!) * 60 + +s!) * 1_000 + +f!.padEnd(3, "0")); };
  return srt.replace(/\ufeff|\r/g, "").split(/\n{2,}/).flatMap(block => {
    const lines = block.trim().split("\n"), at = lines.findIndex(l => /\d+:\d\d:\d\d[,.]\d+ --> \d+:\d\d:\d\d[,.]\d+/.test(l));
    const text = lines.slice(at + 1).join(" ").replace(/<[^>]+>/g, "").trim();
    return at < 0 || !text ? [] : [{ text, startMs: ms(lines[at]!.split("-->")[0]!), endMs: ms(lines[at]!.split("-->")[1]!) }];
  });
}

const readRow = (env: Env, book: string, language: string) => env.DB.prepare("SELECT status, job, data, problems, attempts FROM trailers WHERE book_id = ? AND language = ?").bind(book, language).first<Row>();
/** No story id: a trailer is not part of any one story's budget. Its own limit is its length. */
const studioOf = (env: Env) => createStudio({ db: env.DB, files: new R2FileStore(env.FILES), providers: createProviders(env), mode: env.PROVIDER_MODE ?? "mock", storyId: null });
export type TrailerState = { state: Row["status"] | "none"; inr: number; seconds: number; problems: string[]; subtitles: Subtitle[]; audio: string | null };

async function plan(env: Env, book: Book, language: string, clips?: Clip[]) {
  const original = originalStoryLanguage(book.originalLanguage), manifest = await readManifest(env, book.id, original);
  if (!findLanguage(language)) throw new Fatal("We don't offer that language.");
  if (!manifest) throw new Fatal(`The ${languageName(original)} story has to be finished first`);
  const scenes = manifest.parts.teaser, chosen = clips ?? chooseClips(scenes), laid = layOut(scenes, chosen);
  return { scenes, chosen, laid, original, inr: language === original ? 0 : Math.ceil(laid.durationMs / 1_000 + 1) * PRICES.dubSecond };
}

/** What a trailer would cost, and how far it is. Asks Sarvam if a dub is being made, and saves it when it is done. */
export async function trailerState(env: Env, book: Book, language: string, clips?: Clip[]): Promise<TrailerState> {
  const { inr, laid } = await plan(env, book, language, clips);
  let row = await readRow(env, book.id, language);
  if (row?.status === "making" && row.job) {
    const data = JSON.parse(row.data) as Data, job = row.job;
    try {
      const done = await studioOf(env).dub.result(job, language);
      if (done) {
        const subtitles = readSrt(done.srt, done.audio.durationMs!), problems: string[] = [];
        if (!subtitles.length) problems.push("Sarvam sent no subtitles");
        const foreign = subtitles.flatMap(s => foreignWords(s.text, language));
        if (foreign.length) problems.push(`Not in ${languageName(language)}: ${foreign.slice(0, 5).join(", ")}`);
        if (Math.abs(done.audio.durationMs! - data.durationMs) > 2_000) problems.push(`It plays for ${Math.round(done.audio.durationMs! / 1000)} seconds, and the original for ${Math.round(data.durationMs / 1000)}`);
        await env.DB.prepare("UPDATE trailers SET status = 'check', data = ?, problems = ? WHERE book_id = ? AND language = ? AND job = ? AND status = 'making'")
          .bind(JSON.stringify({ ...data, audio: done.audio, durationMs: done.audio.durationMs!, subtitles } satisfies Data), JSON.stringify(problems), book.id, language, job).run();
      }
    } catch (e) {
      if (!(e instanceof Fatal)) throw e; // a passing fault: the job goes on
      await env.DB.prepare("UPDATE trailers SET status = 'failed', problems = ? WHERE book_id = ? AND language = ? AND job = ?").bind(JSON.stringify([e.message]), book.id, language, job).run();
    }
    row = await readRow(env, book.id, language);
  }
  const data = row && (JSON.parse(row.data) as Data);
  return { state: row?.status ?? "none", inr, seconds: Math.round((data ?? laid).durationMs / 1_000), problems: row ? JSON.parse(row.problems) : [], subtitles: (data ?? laid).subtitles, audio: row && row.status !== "making" ? data!.audio.key : null };
}

/** Cuts the trailer from the teaser. The book's own language is only cut; any other is dubbed in a preset voice. */
export async function makeTrailer(env: Env, book: Book, language: string, { clips, again = false }: { clips?: Clip[]; again?: boolean } = {}): Promise<TrailerState> {
  const { scenes, chosen, laid, original } = await plan(env, book, language, clips);
  const before = await readRow(env, book.id, language);
  if (before && before.status !== "failed" && !again) return trailerState(env, book, language, clips);
  const files = new R2FileStore(env.FILES), parts = [];
  for (const { audio, fromMs, toMs } of laid.cuts) {
    const file = await files.get(audio);
    if (!file) throw new Fatal(`${audio} is missing`);
    parts.push(cutAudio({ data: new Uint8Array(await new Response(file.body).arrayBuffer()), contentType: file.contentType }, fromMs, toMs));
  }
  const joined = joinAudio(parts), hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", joined.data as Uint8Array<ArrayBuffer>)), b => b.toString(16).padStart(2, "0")).join("");
  await files.put(`media/${hash}`, joined.data, joined.contentType);
  const source: StoredMedia = { key: `media/${hash}`, contentType: joined.contentType, durationMs: audioMs(joined) };
  const data: Data = { audio: source, durationMs: source.durationMs!, subtitles: laid.subtitles, pictures: laid.pictures };
  const attempt = (before?.attempts ?? 0) + 1, cut = language === original;
  const save = (status: Row["status"], job: string | null) => env.DB.prepare(`INSERT INTO trailers (book_id, language, status, attempts, job, data) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
    ON CONFLICT (book_id, language) DO UPDATE SET status = excluded.status, attempts = excluded.attempts, job = excluded.job, data = excluded.data, problems = '[]', started_at = excluded.started_at`).bind(book.id, language, status, attempt, job, JSON.stringify(data)).run();
  // The job is cached under its attempt, so a request that dies here is not paid for twice.
  const gender = await env.DB.prepare("SELECT narrator_gender FROM authors WHERE id = ?").bind(book.author.id).first<Gender | null>("narrator_gender");
  if (cut) await save("check", null);
  else await save("making", await studioOf(env).dub.start({ audio: source, from: original, to: language, gender: gender ?? "male", name: `${book.id}-${language}`, sample: [...new Set(chosen.map(c => c.scene))].map(s => scenes[s]!.subtitles.map(l => l.text).join(" ")) }, attempt));
  return trailerState(env, book, language, clips);
}

/** Puts a smaller file of the same recording in place of Sarvam's, which is studio sound of 7 MB. A Worker has no time to compress it itself. */
export async function useSmallerAudio(env: Env, book: Book, language: string, data: Uint8Array): Promise<void> {
  const row = await readRow(env, book.id, language), kind = String.fromCharCode(...data.subarray(4, 8));
  if (row?.status !== "check") throw new Fatal("There is no trailer waiting to be published");
  if (kind !== "ftyp") throw new Fatal("Send the recording as M4A");
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data as Uint8Array<ArrayBuffer>)), b => b.toString(16).padStart(2, "0")).join(""), key = `media/${hash}`;
  await new R2FileStore(env.FILES).put(key, data, "audio/mp4");
  await env.DB.prepare("UPDATE trailers SET data = json_set(data, '$.audio.key', ?, '$.audio.contentType', 'audio/mp4') WHERE book_id = ? AND language = ? AND status = 'check'").bind(key, book.id, language).run();
}

/** A person has watched it. */
export async function publishTrailer(env: Env, book: Book, language: string): Promise<boolean> {
  const row = await env.DB.prepare("UPDATE trailers SET status = 'ready' WHERE book_id = ? AND language = ? AND status IN ('check', 'ready') RETURNING status").bind(book.id, language).first();
  return row !== null;
}

/** The languages a book has a trailer in, in the order of our list. */
export async function trailerLanguages(db: D1Database, book: string): Promise<string[]> {
  const { results } = await db.prepare("SELECT language FROM trailers WHERE book_id = ? AND status = 'ready' ORDER BY language").bind(book).all<{ language: string }>();
  return results.map(r => r.language);
}
export async function readTrailer(env: Env, book: Book, language: string): Promise<Trailer | null> {
  const row = await readRow(env, book.id, language), original = originalStoryLanguage(book.originalLanguage);
  if (row?.status !== "ready") return null;
  const { audio, durationMs, subtitles, pictures } = JSON.parse(row.data) as Data;
  return { language, audio: audio.key, durationMs, subtitles, pictures, sample: isSample(env), dubbedFrom: language === original ? null : original, narratorLabel: `AI portrayal of ${book.author.name}`, languages: await trailerLanguages(env.DB, book.id), book };
}
