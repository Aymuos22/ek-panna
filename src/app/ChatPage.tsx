import { type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";
import type { ApiError, Chat, ChatKind, ChatLine, ChatMessage, ChatOffer, ChatVoice } from "../shared/api.ts";
import { htmlLang, languageName, originalStoryLanguage } from "../shared/languages.ts";
import { CHAT_LIMIT, startersFor } from "../shared/starters.ts";
import { LampOut, Shelf } from "./art/ornaments.tsx";
import { Author } from "./Author.tsx";
import { Book, Page, Ruled, type Way } from "./book.tsx";
import { native } from "./LanguagePicker.tsx";
import { useReaderNav } from "./notifications.tsx";
import { lastOpened } from "./pages.ts";
import { Written, penTime, useFieldPen } from "./Pen.tsx";
import { passCheck, send } from "./send.ts";
import { Speak } from "./Speak.tsx";
import { PORTRAYAL, chatUrl } from "./TalkToAuthor.tsx";
import { Link, LoadError, Note, useApi, useTitle } from "./ui.tsx";
import { useVoice } from "./useVoice.ts";

const FAILED = "We couldn't reach the server. Check your connection and try again.";
/** Sends a message and hands on the answer line by line. */
async function ask(chat: string, body: { text: string; kind: ChatKind; language: string }, onLine: (line: ChatLine) => void, signal: AbortSignal): Promise<string | null> {
  const post = () => fetch(`/api/chats/${chat}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  try {
    let r = await post();
    if (r.status === 403) { const passed = await passCheck(); if (!passed.ok) return passed.message; r = await post(); }
    if (!r.ok || !r.body) return ((await r.json().catch(() => null)) as ApiError | null)?.error.message ?? "Something went wrong on our side. Please try again.";
    const reader = r.body.pipeThrough(new TextDecoderStream() as ReadableWritablePair<string, Uint8Array<ArrayBuffer>>).getReader();
    let rest = "", ended = false;
    for (;;) {
      const { done, value } = await reader.read();
      const lines = (rest + (value ?? "")).split("\n");
      rest = lines.pop()!;
      for (const l of lines) { const line = JSON.parse(l) as ChatLine; ended ||= "done" in line || "removed" in line || "failed" in line; onLine(line); }
      if (done) return ended ? null : "The answer broke off. It may be there when you open this conversation again.";
    }
  } catch { return signal.aborted ? null : FAILED; }
}

export function ChatPage({ id }: { id: string }) {
  const [state, retry] = useApi<ChatOffer>(chatUrl(id));
  const { news, links } = useReaderNav(`/chat/${id}`);
  const offer = state.kind === "ready" ? state.data : null, back: Way = { to: `/book/${encodeURIComponent(id)}`, label: "About this book" };
  lastOpened.book = id;
  useTitle(offer ? `Talk to ${offer.book.author.name}` : "Talk to the author");
  const heads = [<><Link to={back.to} className="link">{back.label}</Link><div className="flex shrink-0 gap-2 sm:gap-6 lg:hidden">{links}</div></>, <div className="ml-auto flex gap-6">{links}</div>] as const;
  if (offer) return <main><p role="status">{news}</p><Talk key={id} first={offer} heads={heads} back={back} /></main>;
  return (
    <main>
      <Book before={back}>
        <Page head={heads[0]}><p role="status">{news}</p>{state.kind === "missing" && <div className="drawing-alone mt-6 lg:mt-24"><Shelf /></div>}</Page>
        <Page quietHead head={heads[1]}>
          <h1 className="mt-2 text-2xl font-semibold lg:mt-10">Talk to the author</h1>
          <div className="mt-6">
            {state.kind === "loading" && <Ruled lines={6} label="Loading the conversation" />}
            {state.kind === "missing" && <Note action={<Link to={back.to} className="btn">{back.label}</Link>}><p>You can't talk to the author of this book yet.</p></Note>}
            {state.kind === "error" && <LoadError what="the conversation" drawing={<LampOut />} retry={retry} />}
          </div>
        </Page>
      </Book>
    </main>
  );
}

/** penMs: how long the pen writes the question. written: it has, and the answer may show. */
type Writing = { kind: ChatKind; reader: string; text: string; leftOut: number; penMs: number; written: boolean };
function Talk({ first, heads, back }: { first: ChatOffer; heads: readonly [ReactNode, ReactNode]; back: Way }) {
  const { book, languages, sample, questions } = first, { author } = book;
  const [language, setLanguage] = useState(() => {
    const asked = new URLSearchParams(location.search).get("language"), own = originalStoryLanguage(book.originalLanguage);
    return [asked, first.chats[0]?.language, own].find(l => l && languages.includes(l)) ?? languages[0]!;
  });
  const [chats, setChats] = useState(first.chats), [left, setLeft] = useState(first.left);
  const [chat, setChat] = useState<string | null>(null), [messages, setMessages] = useState<ChatMessage[]>([]);
  const [writing, setWriting] = useState<Writing | null>(null), [opening, setOpening] = useState(false);
  const [text, setText] = useState(""), [kind, setKind] = useState<ChatKind>("say");
  const [problem, setProblem] = useState(""), [said, setSaid] = useState(""), [fetching, setFetching] = useState<number | null>(null), [sure, setSure] = useState<string | null>(null);
  const voice = useVoice(), log = useRef<HTMLDivElement>(null), field = useRef<HTMLTextAreaElement>(null), leave = useRef(new AbortController());
  const pen = useFieldPen(field, text, setText);
  const busy = writing !== null || opening;
  useEffect(() => { leave.current = new AbortController(); return () => leave.current.abort(); }, []);
  // The newest words stay in sight: in a spread the talk scrolls in its page, on a phone the page itself does.
  useEffect(() => {
    const el = log.current;
    if (!el || (!writing && !messages.length)) return;
    if (el.scrollHeight > el.clientHeight + 1) { el.scrollTop = el.scrollHeight; return; }
    const last = el.lastElementChild as HTMLElement | null, bar = el.nextElementSibling as HTMLElement | null;
    if (!last) return;
    last.style.scrollMarginBottom = `${(bar?.offsetHeight ?? 0) + 16}px`; // on a phone the bar with the field lies over the foot of the page
    last.scrollIntoView({ block: "nearest" });
  }, [messages, writing]);

  const open = async (id: string, itsLanguage: string) => {
    if (busy) return;
    voice.stop(); setProblem(""); setSure(null); setOpening(true);
    const r = await fetch(`/api/chats/${id}`, { signal: leave.current.signal }).then(async x => (x.ok ? await x.json() as Chat : null)).catch(() => null);
    if (leave.current.signal.aborted) return;
    setOpening(false);
    if (!r) return setProblem("We couldn't open that conversation. Please try again.");
    setChat(r.id); setMessages(r.messages); setLanguage(itsLanguage); setKind("say");
  };
  const fresh = () => { if (busy) return; voice.stop(); setChat(null); setMessages([]); setProblem(""); setSaid(""); setKind("say"); field.current?.focus(); };
  const say = async (words: string, how: ChatKind) => {
    const clean = words.trim();
    if (!clean || busy) return;
    voice.stop(); pen.stop(); setProblem(""); setSaid(""); setText("");
    const penMs = penTime(clean);
    setWriting({ kind: how, reader: clean, text: "", leftOut: 0, penMs, written: !penMs });
    const written = new Promise<void>(r => setTimeout(r, penMs)).then(() => setWriting(w => w && { ...w, written: true }));
    const failed = (why: string) => { if (leave.current.signal.aborted) return; setWriting(null); setProblem(why); setText(t => t || clean); };
    let id = chat;
    if (!id) {
      const made = await send<{ id: string }>("POST", chatUrl(book.id), { language });
      if (!made.ok) return failed(made.message);
      id = made.data.id;
      setChat(id);
    }
    const got = { text: "", leftOut: 0, kind: how }, result: { done?: ChatMessage[]; problem?: string } = {};
    const why = await ask(id, { text: clean, kind: how, language }, line => {
      if ("done" in line) { result.done = [line.done.reader, line.done.author]; return setLeft(line.left); }
      if ("removed" in line) result.problem = "That answer didn't pass our checks, so we took it back. Try asking in another way.";
      else if ("failed" in line) result.problem = line.failed;
      else if ("kind" in line) got.kind = line.kind;
      else if ("text" in line) got.text += line.text;
      else got.leftOut = line.leftOut;
      setWriting(w => w && { ...w, ...got });
    }, leave.current.signal);
    if (leave.current.signal.aborted) return;
    if (!result.done) return failed(result.problem ?? why ?? FAILED);
    await written;
    if (leave.current.signal.aborted) return;
    const [mine, theirs] = result.done as [ChatMessage, ChatMessage];
    setWriting(null); setMessages(old => [...old, mine, theirs]);
    setSaid(`${theirs.kind === "ending" ? "Imagined ending. " : ""}${theirs.text}`);
    setChats(old => [{ id: id!, language, at: new Date().toISOString(), first: old.find(c => c.id === id)?.first ?? clean }, ...old.filter(c => c.id !== id)]);
  };
  const remove = async (which: string) => {
    if (sure !== which) return setSure(which);
    const r = await send("DELETE", which === "all" ? "/api/chats" : `/api/chats/${which}`);
    if (!r.ok) return setProblem(r.message);
    setSure(null);
    setChats(old => (which === "all" ? [] : old.filter(c => c.id !== which)));
    if (which === "all" || which === chat) { voice.stop(); setChat(null); setMessages([]); }
    setSaid(which === "all" ? "All conversations are deleted." : "The conversation is deleted.");
  };
  const listen = async (m: ChatMessage) => {
    if (voice.playing === m.id) return voice.stop();
    setProblem(""); setFetching(m.id);
    const why = await voice.play(m.id, async () => {
      const r = await send<ChatVoice>("POST", `/api/chats/${chat}/messages/${m.id}/voice`);
      if (!r.ok) return r.message;
      return r.data;
    });
    if (leave.current.signal.aborted) return;
    setFetching(null);
    if (why) setProblem(why);
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void say(pen.all(), kind); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); void say(pen.all(), kind); } };
  const lang = htmlLang(language), empty = !messages.length && !writing;

  return (
    <Book before={back}>
      <Page head={heads[0]}>
        <div className="flex items-center gap-4 lg:mt-4 lg:flex-col lg:items-start lg:gap-6">
          <div data-travels={`portrait ${author.id}`} className="player-portrait chat-portrait"><Author name={author.name} narrator={author.narrator} level={voice.level} label={`AI portrayal of ${author.name}`} /></div>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold wrap-anywhere lg:text-3xl">Talk to {author.name}</h1>
            <p className="font-sans text-sm text-muted">{PORTRAYAL}</p>
          </div>
        </div>
        <p className="mt-4">About <span className="font-semibold">{book.title}</span>: its people, your theories, and how it might have ended. It can give away the whole story.</p>
        <label className="mt-4 block font-sans text-base">Language
          <select value={language} disabled={busy} onChange={e => setLanguage(e.target.value)} className="field mt-1">
            {languages.map(l => <option key={l} value={l}>{native(l) === languageName(l) ? native(l) : `${native(l)} (${languageName(l)})`}</option>)}
          </select>
        </label>
        {chats.length > 0 && (
          <details className="mt-4">
            <summary className="link">Your conversations ({chats.length})</summary>
            <ul className="divide-y divide-gold border-y border-gold">
              {chats.map(c => (
                <li key={c.id} className="flex items-center justify-between gap-4 py-1">
                  <button type="button" onClick={() => void open(c.id, c.language)} aria-current={c.id === chat || undefined} disabled={busy} className="min-h-12 min-w-0 grow cursor-pointer truncate text-left font-serif text-lg"><span lang={htmlLang(c.language)}>{c.first}</span></button>
                  <button type="button" onClick={() => void remove(c.id)} disabled={busy} className="link shrink-0">{sure === c.id ? "Really delete?" : "Delete"}<span className="sr-only">: {c.first}</span></button>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => void remove("all")} disabled={busy} className="link">{sure === "all" ? "Really delete all of them?" : "Delete all my conversations"}</button>
          </details>
        )}
        <p className="mt-4 font-sans text-sm text-muted">{sample ? "This is a sample: the answers are written beforehand." : "What you write goes to Sarvam's AI for the answer. Please don't share personal details."} We keep your conversations until you delete them, or for 90 days after the last message.</p>
      </Page>
      <Page whole quietHead head={heads[1]}>
        <div className="flex items-center justify-between gap-4 border-b border-gold max-lg:sticky max-lg:top-0 max-lg:z-2 max-lg:mt-6 max-lg:bg-paper">
          <p className="py-2 font-sans text-sm text-muted">{PORTRAYAL}</p>
          {messages.length > 0 && <button type="button" onClick={fresh} disabled={busy} className="link shrink-0 text-sm">New conversation</button>}
        </div>
        <div ref={log} role="group" aria-label="The conversation" tabIndex={0} className="space-y-5 py-4 max-lg:min-h-64 lg:min-h-0 lg:grow lg:overflow-y-auto lg:pr-2">
          {opening && <Ruled lines={4} label="Opening the conversation" />}
          {empty && !opening && (
            <div>
              <h2 className="text-lg font-semibold">Where would you like to begin?</h2>
              <ul className="mt-2 divide-y divide-gold border-y border-gold">
                {startersFor(language, questions[language]).map(s => (
                  <li key={s.text}><button type="button" lang={lang} onClick={() => void say(s.text, s.kind)} className="min-h-12 w-full cursor-pointer py-3 text-left font-serif text-lg text-cover underline decoration-1 underline-offset-4">{s.text}</button></li>
                ))}
              </ul>
            </div>
          )}
          {messages.map(m => m.who === "reader" ? <Mine key={m.id} text={m.text} lang={htmlLang(m.language)} /> : (
            <Theirs key={m.id} name={author.name} message={m} lang={htmlLang(m.language)}>
              <button type="button" onClick={() => void listen(m)} disabled={fetching !== null && fetching !== m.id} className="link">{voice.playing === m.id ? "Stop" : fetching === m.id ? "Getting the voice…" : "Listen"}</button>
            </Theirs>
          ))}
          {writing && <><Mine text={writing.reader} lang={lang} penMs={writing.penMs} />{!writing.written ? null : writing.text ? <Theirs name={author.name} message={{ ...writing, guess: false }} lang={lang} /> : <Ruled lines={3} label={`${author.name} is thinking`} />}</>}
        </div>
        <form onSubmit={submit} className="chat-form border-t border-gold pt-3 max-lg:sticky max-lg:bottom-0 max-lg:z-2 max-lg:-mx-5 max-lg:bg-dim max-lg:px-5 max-lg:pb-3">
          {problem && <p role="alert" className="mb-2">{problem}</p>}
          <p role="status" className="sr-only" lang={said && !said.endsWith("deleted.") ? lang : undefined}>{said}</p>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="sr-only">What do you want to do?</legend>
            {([["say", "Talk"], ["ending", "Imagine an ending"]] as const).map(([k, name]) => <label key={k} className="choice"><input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} className="sr-only" />{name}</label>)}
          </fieldset>
          <label className="mt-2 block font-sans text-sm text-muted">{kind === "say" ? "Your question or theory" : messages.at(-1)?.kind === "ending" ? "What should happen next?" : "How should it go differently?"}
            <span className="relative mt-1 block"><textarea ref={field} lang={lang} value={text} readOnly={pen.dictated} maxLength={CHAT_LIMIT} rows={2} onChange={e => pen.typing(e.target.value)} onKeyDown={onKey} className="field on-lines text-ink" />{pen.drawn(lang)}</span>
          </label>
          <div className="mt-2 flex flex-wrap items-start justify-between gap-x-6">
            <Speak url="/api/chats/dictate" brief onText={words => { const all = `${text.trim()} ${words}`.trim(); pen.dictate(text.trim(), all.slice(0, CHAT_LIMIT)); return all.length <= CHAT_LIMIT; }} />
            <div className="ml-auto flex items-center gap-4">
              <span className="font-sans text-sm text-muted">{left.messages} left today</span>
              <button type="submit" disabled={busy || !text.trim() || left.messages === 0} aria-busy={busy} className="btn">Send</button>
            </div>
          </div>
        </form>
      </Page>
    </Book>
  );
}

const Mine = ({ text, lang, penMs = 0 }: { text: string; lang: string; penMs?: number }) => <div className="ml-8 border-l-2 border-gold pl-4"><p className="font-sans text-sm text-muted">You</p><Written text={text} lang={lang} ms={penMs} className="whitespace-pre-wrap wrap-anywhere" /></div>;

function Theirs({ name, message: { text, kind, guess, leftOut }, lang, children }: { name: string; message: Pick<ChatMessage, "text" | "kind" | "guess" | "leftOut">; lang: string; children?: ReactNode }) {
  return (
    <div className={kind === "ending" ? "border border-gold bg-shade p-4" : ""}>
      <p className="font-sans text-sm text-muted">{kind === "ending" ? <><strong className="text-ink">Imagined ending</strong>, not in the book. AI portrayal of {name}</> : <>AI portrayal of {name}</>}</p>
      <p lang={lang} className="mt-1 font-serif text-lg wrap-anywhere">{text}</p>
      {guess && <p className="mt-1 font-sans text-sm text-muted">Partly a guess: neither the book nor the author's own writings settle this.</p>}
      {leftOut > 0 && <p className="mt-1 font-sans text-sm text-muted">We left out {leftOut === 1 ? "a sentence" : `${leftOut} sentences`} that quoted something we couldn't find in the author's writings.</p>}
      {children}
    </div>
  );
}
