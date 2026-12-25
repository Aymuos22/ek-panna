import type { Part } from "../shared/api.ts";
import { Admin } from "./Admin.tsx";
import { BookPage } from "./BookPage.tsx";
import { Library } from "./Library.tsx";
import { Listen } from "./Listen.tsx";
import { Link, usePath } from "./ui.tsx";

export function App() {
  const path = usePath();
  const [, page, book, language, part] = path.split("/").map(decodeURIComponent);
  if (page === "listen" && book && language) {
    const which: Part = part === "teaser" ? "teaser" : "story";
    return <Listen key={path} book={book} language={language} part={which} />;
  }
  if (page === "book" && book) return <BookPage key={book} id={book} />;
  if (path === "/admin") return <Admin />;
  if (path !== "/") {
    return <main className="mx-auto max-w-3xl px-5 pt-16"><p>That page doesn't exist.</p><Link to="/" className="mt-4 inline-block text-leaf underline">Back to the books</Link></main>;
  }
  return <Library />;
}
