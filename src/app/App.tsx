import { Suspense, lazy, useEffect, useRef, useState } from "react";
import type { Part } from "../shared/api.ts";
import { Ruled } from "./book.tsx";
import { FrontCover, coverIsClosed } from "./FrontCover.tsx";
import { Library } from "./Library.tsx";
import { TopBar } from "./notifications.tsx";
import { Crash, Link, usePath, useTitle } from "./ui.tsx";

// Each screen is its own file, so the contents page doesn't wait for the player. If one can't be fetched, Crash offers to reload.
const bookPage = () => import("./BookPage.tsx");
const AccountPage = lazy(async () => ({ default: (await import("./AccountPage.tsx")).AccountPage }));
const Admin = lazy(async () => ({ default: (await import("./Admin.tsx")).Admin }));
const BookPage = lazy(async () => ({ default: (await bookPage()).BookPage }));
const Listen = lazy(async () => ({ default: (await import("./Listen.tsx")).Listen }));
const RequestPage = lazy(async () => ({ default: (await import("./RequestBook.tsx")).RequestPage }));
const Requests = lazy(async () => ({ default: (await import("./Requests.tsx")).Requests }));
const Reviews = lazy(async () => ({ default: (await import("./Review.tsx")).Reviews }));
const ReviewPage = lazy(async () => ({ default: (await import("./Review.tsx")).ReviewPage }));
const TrailerPage = lazy(async () => ({ default: (await import("./TrailerPage.tsx")).TrailerPage }));
// Every shared part on one page, while developing. It is left out of a build.
const Specimen = import.meta.env.DEV ? lazy(() => import("./Specimen.tsx")) : null;

export function App() {
  const path = usePath();
  const [closed, setClosed] = useState(coverIsClosed);
  const page = useRef<HTMLDivElement>(null), first = useRef(true);
  // After a link is followed, screen readers and the keyboard start at the new page, not at the old link.
  useEffect(() => { if (first.current) first.current = false; else page.current?.focus({ preventScroll: true }); }, [path, closed]);
  // The next screen is nearly always a book.
  useEffect(() => { const t = setTimeout(() => void bookPage().catch(() => {}), 3_000); return () => clearTimeout(t); }, []);
  if (closed) return <FrontCover onOpen={() => setClosed(false)} />;
  return <>{path !== "/" && !/^\/(book|listen)\//.test(path) && <TopBar path={path} />}<div ref={page} tabIndex={-1} className="outline-none"><Crash key={path}><Suspense fallback={<div className="mx-auto max-w-3xl px-5 pt-16"><Ruled label="Loading the page" /></div>}><Page path={path} /></Suspense></Crash></div></>;
}

const TITLES: Record<string, string> = { "/request": "Request a book", "/requests": "My requests", "/account": "Your account", "/admin": "Feedback and clicks", "/review": "Texts to approve" };
function Page({ path }: { path: string }) {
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
  if (path !== "/") {
    return <main className="mx-auto max-w-3xl px-5 pt-16"><h1 className="font-serif text-2xl font-semibold">That page doesn't exist</h1><Link to="/" className="link mt-4">Back to the books</Link></main>;
  }
  return <Library />;
}
