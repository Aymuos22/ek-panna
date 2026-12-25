import { useState } from "react";
import type { BookDetails, StoryLanguage } from "../shared/api.ts";
import { findLanguage, htmlLang, languageName, originalStoryLanguage } from "../shared/languages.ts";
import { rememberAsked } from "./notifications.tsx";
import { type Answer, send } from "./send.ts";
import { Link, go } from "./ui.tsx";

const minutes = (ms: number) => `${Math.max(1, Math.round(ms / 60_000))} min`;
export const native = (code: string) => findLanguage(code)?.native ?? code;
export const missingNote = (sample: boolean) => (sample ? "Not available in the sample version" : "Not available yet");

/** Asks for a language that isn't ready. Asking twice is harmless: everyone shares one run. */
export async function requestStory(book: string, language: string): Promise<Answer<unknown>> {
  const r = await send<unknown>("POST", `/api/stories/${encodeURIComponent(book)}/${encodeURIComponent(language)}`);
  if (r.ok) rememberAsked();
  return r;
}

export function LanguageChoice({ details: { book, languages, sample } }: { details: BookDetails }) {
  const usable = languages.filter(l => l.state !== "unavailable"), rest = languages.filter(l => l.state === "unavailable");
  const original = originalStoryLanguage(book.originalLanguage);
  const [picked, setPicked] = useState(() => (usable.find(l => l.language === original) ?? usable[0])?.language);
  const current = usable.find(l => l.language === picked);
  if (!current) return <p className="mt-6 rounded bg-rule/60 px-3 py-2">The story isn't ready yet.</p>;
  return (
    <section className="mt-6">
      <fieldset>
        <legend className="font-serif text-lg font-semibold">Choose a language</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {usable.map(({ language }) => (
            <label key={language} className="flex min-h-12 cursor-pointer items-center gap-2 rounded border border-rule px-4 has-checked:border-leaf has-checked:bg-leaf has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-leaf">
              <input type="radio" name="language" value={language} checked={language === picked} onChange={() => setPicked(language)} className="sr-only" />
              <span lang={htmlLang(language)} className="text-lg">{native(language)}</span>
              {native(language) !== languageName(language) && <span className="text-sm">{languageName(language)}</span>}
            </label>
          ))}
        </div>
      </fieldset>
      <Action key={current.language} book={book.id} choice={current} isOriginal={current.language === original} />
      {rest.length > 0 && (
        <p className="mt-5 text-sm leading-relaxed text-muted">{missingNote(sample)}: {rest.map(l => languageName(l.language)).join(", ")}.</p>
      )}
    </section>
  );
}

function Action({ book, choice: { language, state, durationMs }, isOriginal }: { book: string; choice: StoryLanguage; isOriginal: boolean }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const to = `/listen/${book}/${language}`, name = languageName(language);
  const button = "inline-flex min-h-12 items-center rounded bg-leaf px-6 text-white";
  if (state === "ready") {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Link to={to} className={button}>Listen in {name}{durationMs ? `, ${minutes(durationMs)}` : ""}</Link>
        <Link to={`${to}/teaser`} className="inline-flex min-h-11 items-center text-leaf underline underline-offset-2">Teaser, no spoilers</Link>
      </div>
    );
  }
  const make = async () => {
    setBusy(true);
    const r = await requestStory(book, language);
    if (r.ok) return go(to);
    setProblem(r.message);
    setBusy(false);
  };
  if (state === "making") return <div className="mt-4"><Link to={to} className={button}>See the progress in {name}</Link></div>;
  return (
    <div className="mt-4">
      <button disabled={busy} onClick={make} className={`${button} cursor-pointer disabled:opacity-70`}>Make it in {name}</button>
      <p className="mt-2 text-muted">{isOriginal ? "This story hasn't been made yet." : "We'll translate the story and record it again. The pictures stay the same."}</p>
      {problem && <p role="alert" className="mt-2">{problem}</p>}
    </div>
  );
}

/** Small picker for the player. onPick gets a language the visitor can open. */
export function LanguageSelect({ details, value, onPick }: { details: BookDetails; value: string; onPick: (choice: StoryLanguage) => void }) {
  const label = (code: string) => (native(code) === languageName(code) ? native(code) : `${native(code)} (${languageName(code)})`);
  const option = (l: StoryLanguage, disabled = false) => <option key={l.language} value={l.language} disabled={disabled && l.language !== value}>{label(l.language)}</option>;
  const of = (...states: StoryLanguage["state"][]) => details.languages.filter(l => states.includes(l.state));
  const ready = of("ready"), other = of("making", "failed", "can-make"), rest = of("unavailable");
  return (
    <select aria-label="Story language" value={value} onChange={e => onPick(details.languages.find(l => l.language === e.target.value)!)}
      className="h-11 max-w-[min(12rem,100%)] cursor-pointer rounded border border-rule bg-page px-2">
      {ready.length > 0 && <optgroup label="Ready to play">{ready.map(l => option(l))}</optgroup>}
      {other.length > 0 && <optgroup label="Not made yet">{other.map(l => option(l))}</optgroup>}
      {rest.length > 0 && <optgroup label={missingNote(details.sample)}>{rest.map(l => option(l, true))}</optgroup>}
    </select>
  );
}
