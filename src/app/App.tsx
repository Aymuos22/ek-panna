import { type ComponentType, Suspense, lazy, useEffect, useRef, useState } from "react";
import type { Part } from "../shared/api.ts";
import { Boards, Book, Page, Ruled } from "./book.tsx";
import { BOARDS, type Cover, Invitation, coverIsClosed, useOpening } from "./FrontCover.tsx";
import { Library } from "./Library.tsx";
import { ReaderSheet } from "./notifications.tsx";
import { Crash, Link, screenFiles, usePath, useTitle } from "./ui.tsx";

/** A screen in its own file, so the contents page doesn't wait for the player. If it can't be fetched, Crash offers to reload.
 * Once the file is here the screen shows at once; lazy alone would show the loading page for a moment each time. */
function screen<P extends object>(load: () => Promise<ComponentType<P>>) {
  let here: ComponentType<P> | null = null;
  const fetched = async () => (here = await load());
  const Later = lazy(async () => ({ default: await fetched() })) as unknown as ComponentType<P>;
  const Shown = (props: P) => { const [Now] = useState(() => here ?? Later); return <Now {...props} />; };
  return Object.assign(Shown, { fetched });
}
const AccountPage = screen(async () => (await import("./AccountPage.tsx")).AccountPage);
const Admin = screen(async () => (await import("./Admin.tsx")).Admin);
const BookPage = screen(async () => (await import("./BookPage.tsx")).BookPage);
const Listen = screen(async () => (await import("./Listen.tsx")).Listen);
const RequestPage = screen(async () => (await import("./RequestBook.tsx")).RequestPage);
const Requests = screen(async () => (await import("./Requests.tsx")).Requests);
const Reviews = screen(async () => (await import("./Review.tsx")).Reviews);
const ReviewPage = screen(async () => (await import("./Review.tsx")).ReviewPage);
const TrailerPage = screen(async () => (await import("./TrailerPage.tsx")).TrailerPage);
Object.assign(screenFiles, { account: AccountPage.fetched, book: BookPage.fetched, listen: Listen.fetched, request: RequestPage.fetched, requests: Requests.fetched, trailer: TrailerPage.fetched });
// Every shared part on one page, while developing. It is left out of a build.
const Specimen = import.meta.env.DEV ? lazy(() => import("./Specimen.tsx")) : null;
// Two art directions to choose from, while developing.
const Directions = import.meta.env.DEV ? lazy(() => import("./directions/Directions.tsx")) : null;

export function App() {
  const path = usePath();
  const [cover, setCover] = useState<Cover>(() => (coverIsClosed() ? "closed" : "open")), closed = cover === "closed";
  const [started] = useState(cover); // on this visit
  const page = useRef<HTMLDivElement>(null), first = useRef(true);
  useOpening(page, cover, setCover);
  // After a link is followed, screen readers and the keyboard start at the new page, not at the old link.
  useEffect(() => { if (first.current) first.current = false; else page.current?.focus({ preventScroll: true }); }, [path, closed]);
  // The screens a page turns to, once this one has settled.
  useEffect(() => { const t = setTimeout(() => void Promise.all([BookPage, Listen, Requests, RequestPage].map(x => x.fetched())).catch(() => {}), 3_000); return () => clearTimeout(t); }, []);
  const waiting = <Book><Page><div className="pt-16"><Ruled label="Loading the page" /></div></Page><Page>{null}</Page></Book>;
  return (
    <div ref={page} tabIndex={-1} data-cover={cover === "open" ? undefined : cover} className={`outline-none ${started === "closed" && cover === "open" ? "was-closed" : ""}`} onClick={closed ? () => setCover("opening") : undefined}>
      {closed && <Invitation />}
      <div inert={closed}><Boards value={cover === "open" ? null : BOARDS}><Crash key={path}><Suspense fallback={waiting}><Screen path={path} /></Suspense></Crash></Boards></div>
    </div>
  );
}

const TITLES: Record<string, string> = { "/request": "Request a book", "/requests": "My requests", "/account": "Your account", "/admin": "Feedback and clicks", "/review": "Texts to approve" };
function Screen({ path }: { path: string }) {
  useTitle(TITLES[path] ?? null);
  const [, page, book, language, part] = path.split("/").map(decodeURIComponent);
  if (page === "listen" && book && language) {
    const which: Part = part === "teaser" ? "teaser" : "story";
    return <Listen key={path} book={book} language={language} part={which} />;
  }
  if (page === "trailer" && book && language) return <TrailerPage key={path} book={book} language={language} />;
  if (page === "book" && book) return <BookPage key={book} id={book} />;
  if (page === "review") return book ? <ReviewPage key={book} id={book} /> : <Reviews />;
  if (path === "/request") return <RequestPage />;
  if (path === "/account") return <AccountPage />;
  if (path === "/requests") return <Requests />;
  if (path === "/admin") return <Admin />;
  if (Specimen && page === "specimen") return <Specimen />;
  if (Directions && page === "directions") return <Directions />;
  if (path !== "/") {
    return <ReaderSheet><h1 className="mt-4 text-3xl font-semibold lg:mt-10">That page doesn't exist</h1><p className="mt-4">The address may be wrong, or the page was taken out.</p><Link to="/" className="btn mt-6">See the contents</Link></ReaderSheet>;
  }
  return <Library />;
}
