import { Hono } from "hono";
import type { ApiError, Health } from "../shared/api.ts";
import { getBook, listBooks } from "./books.ts";
import { createProviders } from "./providers/index.ts";

const app = new Hono<{ Bindings: Env }>().basePath("/api");
const error = (code: string, message: string): ApiError => ({ error: { code, message } });

app.get("/health", async c => {
  createProviders(c.env.PROVIDER_MODE); // throws on a bad mode
  await c.env.DB.prepare("SELECT 1 FROM books LIMIT 1").run();
  return c.json<Health>({ ok: true, providerMode: c.env.PROVIDER_MODE ?? "mock" });
});
app.get("/books", async c => c.json({ books: await listBooks(c.env.DB) }));
app.get("/books/:id", async c => {
  const book = await getBook(c.env.DB, c.req.param("id"));
  return book ? c.json({ book }) : c.json(error("not_found", "We don't have that book."), 404);
});

app.notFound(c => c.json(error("not_found", "No such endpoint."), 404));
app.onError((err, c) => {
  console.error(JSON.stringify({ path: c.req.path, error: err.message }));
  return c.json(error("internal", "Something went wrong on our side."), 500);
});

export default app;
