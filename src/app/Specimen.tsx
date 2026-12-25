import { useState } from "react";
import { LANGUAGES, htmlLang } from "../shared/languages.ts";
import { Book, Entry, InkLine, Page, PartHeading, Plate, RibbonBar, Ruled, Stamp, Tabs, ThemeToggle } from "./book.tsx";
import { Link, LoadError, Note } from "./ui.tsx";

/** Development only: every shared part, to look at and to test. The words are filler, not from any book. */
export default function Specimen() {
  const [at, setAt] = useState(178_000);
  const [day, setDay] = useState("7");
  return (
    <main className="pb-16 lg:pb-0">
      <Book>
        <Page folio="ii" head={<><Link to="/" className="link">All books</Link><ThemeToggle /></>}>
          <h1 className="text-3xl font-semibold">Specimen</h1>
          <p className="mt-2 text-muted">Reading text is Noto Serif at 18 pixels. A line holds sixty to seventy letters, which is easy on the eye.</p>
          <div className="mt-6 flex flex-wrap gap-4"><button className="btn">Main</button><button className="btn-quiet">Quiet</button><button className="btn-danger">Delete</button><button className="btn" disabled>Not now</button><a href="#fields" className="link">A link</a></div>
          <fieldset className="mt-6"><legend>Days</legend><div className="mt-2 flex flex-wrap gap-2">{["3", "7", "14"].map(d => <label key={d} className="choice"><input type="radio" name="d" className="sr-only" checked={day === d} onChange={() => setDay(d)} />{d} days</label>)}</div></fieldset>
          <label id="fields" className="mt-6 block">Title<input className="field mt-1" defaultValue="Godaan" /></label>
          <label className="mt-4 block">Part<select className="field mt-1"><option>All parts</option></select></label>
          <div className="mt-6 flex flex-wrap gap-4"><Stamp at="2026-12-26T09:00:00Z">Ready</Stamp><Stamp tone="muted">Queued</Stamp><Stamp tone="ribbon">Stopped</Stamp></div>
          <div className="mt-6"><InkLine percent={40} label="Progress" /></div>
          <div className="mt-6"><RibbonBar value={at} max={596_000} marks={[62_000, 116_000, 203_000, 271_000]} label="Position" text={`${at / 1000} seconds`} onSeek={setAt} /></div>
        </Page>
        <Page folio="iii" head={<span>Running header</span>}>
          <PartHeading number={1}>Social novels</PartHeading>
          <Entry number={1} title="Godaan" end="10 min">Premchand · Hindi, 1936</Entry>
          <Entry number={2} title="A title long enough to need a second line on a phone" end="Not told yet" quiet>Somebody · Bengali, 1910</Entry>
          <ul className="mt-6">{LANGUAGES.map((l, i) => <li key={l.code}><Entry number={i + 1} title={l.native} lang={htmlLang(l.code)} end={l.name} current={i === 0} /></li>)}</ul>
          <div className="mt-6"><Plate caption="Plate 1. A caption"><div className="aspect-video bg-shade" /></Plate></div>
          <div className="mt-6"><Note title="Nothing here yet" action={<button className="btn-quiet">Request a book</button>}><p>An empty page says what to do next.</p></Note></div>
          <div className="mt-6"><LoadError what="the books" retry={() => {}} /></div>
          <div className="mt-6"><Ruled label="Loading" /></div>
        </Page>
      </Book>
      <Tabs items={[{ to: "/specimen", label: "Contents", current: true }, { to: "/", label: "Search" }, { to: "/requests", label: "My requests" }]} />
    </main>
  );
}
