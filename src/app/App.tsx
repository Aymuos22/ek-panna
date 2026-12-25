import { Suspense, lazy, useEffect, useRef } from "react";
import type { Part } from "../shared/api.ts";
import { AccountPage } from "./AccountPage.tsx";
import { Admin } from "./Admin.tsx";
import { BookPage } from "./BookPage.tsx";
import { Library } from "./Library.tsx";
import { Listen } from "./Listen.tsx";
import { ReviewPage, Reviews } from "./Review.tsx";
import { RequestPage } from "./RequestBook.tsx";
import { Requests } from "./Requests.tsx";
import { TopBar } from "./notifications.tsx";
import { TrailerPage } from "./TrailerPage.tsx";
import { Crash, Link, usePath, useTitle } from "./ui.tsx";

// Every shared part on one page, while developing. It is left out of a build.
const Specimen = import.meta.env.DEV ? lazy(() => import("./Specimen.tsx")) : null;

export function App() {
  const path = usePath();
  const page = useRef<HTMLDivElement>(null), first = useRef(true);
  // After a link is followed, screen readers and the keyboard start at the new page, not at the old link.
  useEffect(() => { if (first.current) first.current = false; else page.current?.focus({ preventScroll: true }); }, [path]);
  return <><TopBar path={path} /><div ref={page} tabIndex={-1} className="outline-none"><Crash key={path}><Page path={path} /></Crash></div></>;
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
  if (Specimen && page === "specimen") return <Suspense><Specimen /></Suspense>;
  if (path !== "/") {
    return <main className="mx-auto max-w-3xl px-5 pt-16"><h1 className="font-serif text-2xl font-semibold">That page doesn't exist</h1><Link to="/" className="link mt-4">Back to the books</Link></main>;
  }
  return <Library />;
}
