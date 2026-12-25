import type { Part } from "../shared/api.ts";
import { Admin } from "./Admin.tsx";
import { BookPage } from "./BookPage.tsx";
import { Library } from "./Library.tsx";
import { Listen } from "./Listen.tsx";
import { RequestPage } from "./RequestBook.tsx";
import { Requests } from "./Requests.tsx";
import { Bell } from "./notifications.tsx";
import { Link, usePath } from "./ui.tsx";

export function App() {
  const path = usePath();
  return <><Bell path={path} /><Page path={path} /></>;
}

function Page({ path }: { path: string }) {
  const [, page, book, language, part] = path.split("/").map(decodeURIComponent);
  if (page === "listen" && book && language) {
    const which: Part = part === "teaser" ? "teaser" : "story";
    return <Listen key={path} book={book} language={language} part={which} />;
  }
  if (page === "book" && book) return <BookPage key={book} id={book} />;
  if (path === "/request") return <RequestPage />;
  if (path === "/requests") return <Requests />;
  if (path === "/admin") return <Admin />;
  if (path !== "/") {
    return <main className="mx-auto max-w-3xl px-5 pt-16"><p>That page doesn't exist.</p><Link to="/" className="mt-4 inline-block text-leaf underline">Back to the books</Link></main>;
  }
  return <Library />;
}
