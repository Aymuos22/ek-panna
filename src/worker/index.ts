import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { getCookie, setCookie } from "hono/cookie";
import { findLanguage } from "../shared/languages.ts";
import type { ApiError, BookDetails, Health } from "../shared/api.ts";
import { findBook, listBooks } from "./books.ts";
import { isTarget, parseFeedback, readFeedback, report, saveClick, saveFeedback } from "./feedback.ts";
import { createProviders } from "./providers/index.ts";
import { Fatal } from "./pipeline/errors.ts";
import { estimate, isSample, progress, readManifest, runDetails, startStory, storyId, storyLanguages, visitorCanStart } from "./stories.ts";
import { KvFileStore } from "./storage.ts";

export { StoryWorkflow } from "./workflow.ts";

const app = new Hono<{ Bindings: Env }>().basePath("/api");
const error = (code: string, message: string): ApiError => ({ error: { code, message } });

app.get("/health", async c => {
  createProviders(c.env.PROVIDER_MODE); // throws on a bad mode
  await c.env.DB.prepare("SELECT 1 FROM books LIMIT 1").run();
  return c.json<Health>({ ok: true, providerMode: c.env.PROVIDER_MODE ?? "mock" });
});
app.get("/books", async c => {
  const { q, genre, language } = c.req.query();
  return c.json(await listBooks(c.env.DB, { q: q?.slice(0, 100), genre, language }));
});
app.get("/books/:id", async c => {
  const found = await findBook(c.env.DB, c.req.param("id"));
  if (!found || "rejected" in found) return c.json(error("not_found", "We don't have that book."), 404);
  return c.json<BookDetails>({ book: found.book, languages: await storyLanguages(c.env, found.book.id), sample: isSample(c.env) });
});

app.get("/stories/:book/:language", async c => {
  const manifest = await readManifest(c.env, c.req.param("book"), c.req.param("language"));
  return manifest ? c.json({ manifest }) : c.json(error("not_found", "This story isn't ready yet."), 404);
});
app.get("/stories/:book/:language/progress", async c => {
  const p = await progress(c.env, c.req.param("book"), c.req.param("language"));
  return p ? c.json(p, 200, { "cache-control": "no-store" }) : c.json(error("not_found", "We don't have that story."), 404);
});
// A visitor asks for a language. Refused before anything else happens if it would cost money.
app.post("/stories/:book/:language", async c => {
  const { book, language } = c.req.param();
  if (!visitorCanStart(c.env, book, language)) return c.json(error("not_available", "This language isn't available yet."), 403);
  try {
    return c.json(await startStory(c.env, book, language), 202);
  } catch (e) {
    if (e instanceof Fatal) return c.json(error("cannot_generate", e.message), 422);
    throw e;
  }
});
// A random ID, made only when someone sends feedback or opens a book link. It says nothing about who they are.
const READER = "reader";
const reader = (c: Context) => { const id = getCookie(c, READER); return id && /^[0-9a-f-]{36}$/.test(id) ? id : null; };
function readerOrNew(c: Context) {
  const id = reader(c) ?? crypto.randomUUID();
  setCookie(c, READER, id, { path: "/api", httpOnly: true, sameSite: "Lax", secure: new URL(c.req.url).protocol === "https:", maxAge: 365 * 86_400 });
  return id;
}
/** Requiring JSON means another website's form cannot post here. */
const small = bodyLimit({ maxSize: 4_096, onError: c => c.json(error("too_large", "That's too long."), 413) });
const readJson = async (c: Context): Promise<unknown> =>
  c.req.header("content-type")?.startsWith("application/json") ? c.req.json().catch(() => undefined) : undefined;
const playable = async (c: Context<{ Bindings: Env }>, book: string, language: string) => {
  const found = await findBook(c.env.DB, book);
  return !!found && "book" in found && found.book.stories.some(s => s.language === language);
};

app.get("/stories/:book/:language/feedback", async c => {
  const id = reader(c);
  return c.json({ feedback: id && await readFeedback(c.env.DB, id, storyId(c.req.param("book"), c.req.param("language"))) }, 200, { "cache-control": "no-store" });
});
app.put("/stories/:book/:language/feedback", small, async c => {
  const { book, language } = c.req.param(), feedback = parseFeedback(await readJson(c));
  if (typeof feedback === "string") return c.json(error("bad_feedback", feedback), 400);
  if (!(await playable(c, book, language))) return c.json(error("not_found", "We don't have that story."), 404);
  await saveFeedback(c.env.DB, readerOrNew(c), storyId(book, language), feedback);
  return c.json({ feedback });
});
app.post("/books/:book/clicks", small, async c => {
  const body = (await readJson(c)) as { target?: unknown; language?: unknown } | null | undefined, book = c.req.param("book");
  if (!isTarget(body?.target) || typeof body.language !== "string" || !findLanguage(body.language)) return c.json(error("bad_click", "Unknown link."), 400);
  const found = await findBook(c.env.DB, book);
  if (!found || "rejected" in found) return c.json(error("not_found", "We don't have that book."), 404);
  await saveClick(c.env.DB, readerOrNew(c), book, body.language, body.target);
  return c.body(null, 204);
});
// Only generated media is public. Keys are content hashes, so files never change.
app.get("/files/media/:key{[0-9a-f]{64}}", async c => {
  const file = await new KvFileStore(c.env.FILES).get(`media/${c.req.param("key")}`);
  if (!file) return c.json(error("not_found", "No such file."), 404);
  return new Response(file.body, {
    headers: {
      "content-type": file.contentType,
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'", // an SVG opened directly runs nothing
    },
  });
});

// Generation can cost money: local development, or the admin token.
app.use("/admin/*", async (c, next) => {
  const token = (c.env as { ADMIN_TOKEN?: string }).ADMIN_TOKEN;
  const allowed = import.meta.env.DEV || (token && c.req.header("authorization") === `Bearer ${token}`);
  if (!allowed) return c.notFound();
  await next();
});
app.get("/admin/report", async c => c.json(await report(c.env.DB), 200, { "cache-control": "no-store" }));
app.post("/admin/stories/:book/:language", async c => {
  const { book, language } = c.req.param();
  try {
    const cost = await estimate(c.env, book, language), providerMode = c.env.PROVIDER_MODE ?? "mock";
    if (c.req.query("confirm") !== "yes") return c.json({ providerMode, estimate: cost });
    return c.json({ providerMode, estimate: cost, ...(await startStory(c.env, book, language, { rerun: c.req.query("rerun") === "yes", takeover: c.req.query("takeover") === "yes" })) }, 202);
  } catch (e) {
    if (e instanceof Fatal) return c.json(error("cannot_generate", e.message), 422);
    throw e;
  }
});
app.get("/admin/stories/:id", async c => {
  const p = await runDetails(c.env, c.req.param("id"));
  return p ? c.json(p) : c.json(error("not_found", "No such story."), 404);
});

app.notFound(c => c.json(error("not_found", "No such endpoint."), 404));
app.onError((err, c) => {
  console.error(JSON.stringify({ path: c.req.path, error: err.message }));
  return c.json(error("internal", "Something went wrong on our side."), 500);
});

export default app;
