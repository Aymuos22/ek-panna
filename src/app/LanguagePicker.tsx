import { type ReactNode, useEffect, useState } from "react";
import type { BookDetails, StoryLanguage } from "../shared/api.ts";
import { findLanguage, htmlLang, languageName, originalStoryLanguage } from "../shared/languages.ts";
import { rememberAsked } from "./notifications.tsx";
import { type Answer, send } from "./send.ts";
import { Link, go, prepare, storyUrl } from "./ui.tsx";

export const minutes = (ms: number) => `${Math.max(1, Math.round(ms / 60_000))} min`;
export const native = (code: string) => findLanguage(code)?.native ?? code;
export const missingNote = (sample: boolean) => (sample ? "Not available in the sample version" : "Not available yet");

/** Asks for a language that isn't ready. Asking twice is harmless: everyone shares one run. */
export async function requestStory(book: string, language: string): Promise<Answer<unknown>> {
  const r = await send<unknown>("POST", `/api/stories/${encodeURIComponent(book)}/${encodeURIComponent(language)}`);
  if (r.ok) rememberAsked();
  return r;
}

export function LanguageChoice({ details: { book, languages, sample }, onPick }: { details: BookDetails; onPick: (language: string) => void }) {
  const usable = languages.filter(l => l.state !== "unavailable"), rest = languages.filter(l => l.state === "unavailable");
  const original = originalStoryLanguage(book.originalLanguage);
  const [picked, setPicked] = useState(() => (usable.find(l => l.language === original) ?? usable[0])?.language);
  const current = usable.find(l => l.language === picked);
  if (!current) return <div className="mt-8"><p className="text-xl font-semibold">Not told yet</p><p className="mt-2">The story of this book isn't ready. You can read the original below.</p></div>;
  return (
    <>
      <fieldset className="mt-8">
        <legend className="font-serif text-lg font-semibold">Choose a language</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {usable.map(({ language }) => (
            <label key={language} className="choice">
              <input type="radio" name="language" value={language} checked={language === picked} onChange={() => { setPicked(language); onPick(language); }} className="sr-only" />
              {native(language) === languageName(language) ? languageName(language) : <><span lang={htmlLang(language)} className="font-native text-lg">{native(language)}</span><span className="text-sm">{languageName(language)}</span></>}
            </label>
          ))}
        </div>
      </fieldset>
      <Action key={current.language} book={book.id} choice={current} isOriginal={current.language === original} />
      {rest.length > 0 && <p className="mt-4 font-sans text-sm text-muted">{missingNote(sample)}: {rest.map(l => languageName(l.language)).join(", ")}.</p>}
    </>
  );
}

/** The main button. On a phone it stays within reach of a thumb while its page is on the screen. */
const Reach = ({ children }: { children: ReactNode }) => <div className="mt-4 max-sm:sticky max-sm:bottom-0 max-sm:z-1 max-sm:-mx-5 max-sm:grid max-sm:border-t max-sm:border-muted max-sm:bg-dim max-sm:px-5 max-sm:pt-3 max-sm:pb-[calc(0.75rem+env(safe-area-inset-bottom))]">{children}</div>;

function Action({ book, choice: { language, state, durationMs }, isOriginal }: { book: string; choice: StoryLanguage; isOriginal: boolean }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const to = `/listen/${book}/${language}`, name = languageName(language);
  useEffect(() => { // the story behind the main button, once the page is still
    if (state !== "ready") return;
    const t = setTimeout(() => prepare(storyUrl(book, language)), 800);
    return () => clearTimeout(t);
  }, [state, book, language]);
  if (state === "ready") {
    return (
      <>
        <Reach><Link to={to} className="btn">Listen in {name}{durationMs ? `, ${minutes(durationMs)}` : ""}</Link></Reach>
        <Link to={`${to}/teaser`} className="link mt-2 self-start">Teaser, no spoilers</Link>
      </>
    );
  }
  const make = async () => {
    setBusy(true);
    const r = await requestStory(book, language);
    if (r.ok) return go(to);
    setProblem(r.message);
    setBusy(false);
  };
  if (state === "making") return <Reach><Link to={to} className="btn">See the progress in {name}</Link></Reach>;
  return (
    <>
      <Reach><button type="button" disabled={busy} onClick={make} className="btn">{busy ? "Starting…" : `Make it in ${name}`}</button></Reach>
      {problem && <p role="alert" className="mt-4 text-ribbon">{problem}</p>}
      <p className="mt-4 text-base text-muted">{isOriginal ? "This story hasn't been made yet." : "We'll translate the story and record it again. The pictures stay the same."}</p>
    </>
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
      className="h-11 max-w-[min(12rem,100%)] cursor-pointer rounded border border-muted bg-paper px-2">
      {ready.length > 0 && <optgroup label="Ready to play">{ready.map(l => option(l))}</optgroup>}
      {other.length > 0 && <optgroup label="Not made yet">{other.map(l => option(l))}</optgroup>}
      {rest.length > 0 && <optgroup label={missingNote(details.sample)}>{rest.map(l => option(l, true))}</optgroup>}
    </select>
  );
}
