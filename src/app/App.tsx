import { type ComponentType, Suspense, lazy, useEffect, useRef, useState } from "react";
import type { Part } from "../shared/api.ts";
import { TornLeaf } from "./art/ornaments.tsx";
import { Boards, Book, CONTENTS, Page, Ruled } from "./book.tsx";
import { BOARDS, type Cover, Invitation, coverIsClosed, useOpening } from "./FrontCover.tsx";
import { Library } from "./Library.tsx";
import { useReaderNav } from "./notifications.tsx";
import { AFTERWORD } from "./pages.ts";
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
const ChatPage = screen(async () => (await import("./ChatPage.tsx")).ChatPage);
const BookPage = screen(async () => (await import("./BookPage.tsx")).BookPage);
const Listen = screen(async () => (await import("./Listen.tsx")).Listen);
const RequestPage = screen(async () => (await import("./RequestBook.tsx")).RequestPage);
const Requests = screen(async () => (await import("./Requests.tsx")).Requests);
const Reviews = screen(async () => (await import("./Review.tsx")).Reviews);
const ProfilePage = screen(async () => (await import("./Profiles.tsx")).ProfilePage);
const ReviewPage = screen(async () => (await import("./Review.tsx")).ReviewPage);
const TrailerPage = screen(async () => (await import("./TrailerPage.tsx")).TrailerPage);
Object.assign(screenFiles, { account: AccountPage.fetched, book: BookPage.fetched, chat: ChatPage.fetched, listen: Listen.fetched, request: RequestPage.fetched, requests: Requests.fetched, trailer: TrailerPage.fetched });
// Every shared part on one page, while developing. It is left out of a build.
const Specimen = import.meta.env.DEV ? lazy(() => import("./Specimen.tsx")) : null;

export function App() {
  const address = usePath(), [path = "/", spread] = address.split("#"), after = spread !== undefined && AFTERWORD === `#${spread}`;
  const [cover, setCover] = useState<Cover>(() => (coverIsClosed() ? "closed" : "open")), closed = cover === "closed";
  const [started] = useState(cover); // on this visit
  const page = useRef<HTMLDivElement>(null), first = useRef(true);
  useOpening(page, cover, setCover);
  // After a link is followed, screen readers and the keyboard start at the new page, not at the old link.
  useEffect(() => { if (first.current) first.current = false; else page.current?.focus({ preventScroll: true }); }, [address, closed]);
  // The screens a page turns to, once this one has settled.
  useEffect(() => { const t = setTimeout(() => void Promise.all([BookPage, Listen, Requests, RequestPage].map(x => x.fetched())).catch(() => {}), 3_000); return () => clearTimeout(t); }, []);
  const waiting = <Book><Page><div className="pt-16"><Ruled label="Loading the page" /></div></Page><Page>{null}</Page></Book>;
  return (
    <div ref={page} tabIndex={-1} data-cover={cover === "open" ? undefined : cover} className={`outline-none ${started === "closed" && cover === "open" ? "was-closed" : ""}`} onClick={closed ? () => setCover("opening") : undefined}>
      {closed && <Invitation />}
      <div inert={closed}><Boards value={cover === "open" ? null : BOARDS}><Crash key={path}><Suspense fallback={waiting}><Screen path={path} after={after} /></Suspense></Crash></Boards></div>
    </div>
  );
}

function NotFound() {
  const { news, links } = useReaderNav(location.pathname);
  return (
    <main>
      <Book before={CONTENTS}>
        <Page head={<><Link to="/" className="link">Contents</Link><div className="flex shrink-0 gap-2 sm:gap-6 lg:hidden">{links}</div></>}>
          <p role="status">{news}</p>
          <div className="drawing-alone mt-6 lg:mt-24"><TornLeaf /></div>
        </Page>
        <Page quietHead head={<div className="ml-auto flex gap-6">{links}</div>}>
          <h1 className="mt-2 text-3xl font-semibold lg:mt-10">That page doesn't exist</h1>
          <p className="mt-4">The address may be wrong, or the page was taken out.</p>
          <Link to="/" className="btn mt-6 self-start">See the contents</Link>
        </Page>
      </Book>
    </main>
  );
}

const TITLES: Record<string, string> = { "/request": "Request a book", "/requests": "My requests", "/account": "Your account", "/admin": "Feedback and clicks", "/review": "Texts to approve" };
function Screen({ path, after }: { path: string; after: boolean }) {
  useTitle(TITLES[path] ?? null);
  const [, page, book, language, part] = path.split("/").map(decodeURIComponent);
  if (page === "listen" && book && language) {
    const which: Part = part === "teaser" ? "teaser" : "story";
    return <Listen key={path} book={book} language={language} part={which} after={after} />;
  }
  if (page === "trailer" && book && language) return <TrailerPage key={path} book={book} language={language} />;
  if (page === "book" && book) return <BookPage key={book} id={book} />;
  if (page === "chat" && book) return <ChatPage key={book} id={book} />;
  if (page === "review" && book === "author" && language) return <ProfilePage key={language} id={language} />;
  if (page === "review") return book ? <ReviewPage key={book} id={book} /> : <Reviews />;
  if (path === "/request") return <RequestPage />;
  if (path === "/account") return <AccountPage />;
  if (path === "/requests") return <Requests />;
  if (path === "/admin") return <Admin />;
  if (Specimen && page === "specimen") return <Specimen />;
  if (path !== "/") {
    return <NotFound />;
  }
  return <Library />;
}
