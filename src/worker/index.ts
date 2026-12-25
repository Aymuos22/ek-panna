import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { getCookie, setCookie } from "hono/cookie";
import { findLanguage } from "../shared/languages.ts";
import type { ApiError, BookDetails, Config, Health } from "../shared/api.ts";
import { findBook, listBooks } from "./books.ts";
import { isTarget, parseFeedback, readFeedback, report, saveClick, saveFeedback } from "./feedback.ts";
import { createProviders } from "./providers/index.ts";
import { Fatal, NotCharged, Paused } from "./pipeline/errors.ts";
import { estimate, isSample, progress, readManifest, runDetails, startStory, storyId, storyLanguages } from "./stories.ts";
import { isHuman, passesTurnstile, rememberHuman, turnstileKeys } from "./human.ts";
import { listNotifications, markRead, parseSubscription, pushKeys, saveSubscription } from "./notify.ts";
import { type Outcome, findCandidates, listRequests, requestBook, requestStory } from "./requests.ts";
import { FRAMES, type Frame, drawFrame, frameCost, useNarrator } from "./narrators.ts";
import { approve, changeDraft, listReviews, readReview, rewrite } from "./reviews.ts";
import { KvFileStore } from "./storage.ts";

export { StoryWorkflow } from "./workflow.ts";

const app = new Hono<{ Bindings: Env }>().basePath("/api");
const error = (code: string, message: string): ApiError => ({ error: { code, message } });

app.get("/health", async c => {
  createProviders(c.env); // throws if the mode or its keys are wrong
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
// A random ID, made only when someone sends or asks for something. It says nothing about who they are.
const READER = "reader";
const reader = (c: Context) => { const id = getCookie(c, READER); return id && /^[0-9a-f-]{36}$/.test(id) ? id : null; };
/** The visitor, if they passed a bot check in the last hour. The app answers "check_needed" with a check and tries again. */
const person = async (c: Context<{ Bindings: Env }>) => { const id = reader(c); return id && await isHuman(c.env.DB, id) ? id : null; };
const checkNeeded = (c: Context) => c.json(error("check_needed", "Please confirm you're a person."), 403);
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

app.get("/config", c => c.json<Config>({ sample: isSample(c.env), turnstileKey: turnstileKeys(c.env)?.site ?? null, pushKey: pushKeys(c.env)?.publicKey ?? null }));
app.post("/verify", small, async c => {
  const { token } = ((await readJson(c)) ?? {}) as { token?: unknown };
  if (!(await passesTurnstile(c.env, token))) return c.json(error("check_failed", "We couldn't confirm that you're a person."), 403);
  await rememberHuman(c.env.DB, readerOrNew(c));
  return c.json({ ok: true });
});

const answer = (c: Context, o: Outcome) => "refused" in o
  ? c.json(error(o.refused === "limit" ? "limit" : o.refused === "rights" ? "cannot_use" : "not_available", o.reasons.join(" ")), o.refused === "limit" ? 429 : o.refused === "rights" ? 422 : 403)
  : c.json(o, 202);
/** Someone asks for a language of a book we have. */
app.post("/stories/:book/:language", async c => {
  const user = await person(c);
  if (!user) return checkNeeded(c);
  try {
    return answer(c, await requestStory(c.env, user, c.req.param("book"), c.req.param("language")));
  } catch (e) {
    if (e instanceof Fatal) return c.json(error("cannot_use", e.message), 422);
    throw e;
  }
});
const LOOKUP_DOWN = "We couldn't reach Wikidata or Wikisource. Please try again in a minute.";
app.post("/requests/search", small, async c => {
  if (!(await person(c))) return checkNeeded(c);
  const { title, author } = ((await readJson(c)) ?? {}) as { title?: unknown; author?: unknown };
  if (typeof title !== "string" || !title.trim() || title.length > 100 || (author !== undefined && (typeof author !== "string" || author.length > 100)))
    return c.json(error("bad_request", "Type the book's title."), 400);
  try { return c.json({ books: await findCandidates(c.env, title, (author as string | undefined) ?? "") }); } catch (e) {
    console.warn(JSON.stringify({ lookup: (e as Error).message }));
    return c.json(error("lookup_failed", LOOKUP_DOWN), 502);
  }
});
app.post("/requests", small, async c => {
  const user = await person(c);
  if (!user) return checkNeeded(c);
  const { id, language } = ((await readJson(c)) ?? {}) as { id?: unknown; language?: unknown };
  if (typeof id !== "string" || !/^Q\d{1,12}$/.test(id) || typeof language !== "string") return c.json(error("bad_request", "Choose a book and a language."), 400);
  try { return answer(c, await requestBook(c.env, user, id, language)); } catch (e) {
    console.warn(JSON.stringify({ request: id, error: (e as Error).message }));
    return e instanceof Fatal ? c.json(error("cannot_use", e.message), 422) : c.json(error("lookup_failed", LOOKUP_DOWN), 502);
  }
});
const fresh = { "cache-control": "no-store" };
app.get("/requests", async c => { const id = reader(c); return c.json({ requests: id ? await listRequests(c.env, id) : [] }, 200, fresh); });
app.get("/notifications", async c => { const id = reader(c); return c.json(id ? await listNotifications(c.env.DB, id) : { unread: 0, items: [] }, 200, fresh); });
app.put("/notifications/read", small, async c => {
  const id = reader(c), { bookId, language } = ((await readJson(c)) ?? {}) as { bookId?: unknown; language?: unknown };
  if (id) await markRead(c.env.DB, id, typeof bookId === "string" && typeof language === "string" ? storyId(bookId, language) : null);
  return c.body(null, 204);
});
app.post("/push", small, async c => {
  const user = await person(c), subscription = parseSubscription(await readJson(c));
  if (!user) return checkNeeded(c);
  if (!subscription) return c.json(error("bad_subscription", "This browser's notifications aren't supported."), 400);
  await saveSubscription(c.env.DB, user, subscription);
  return c.body(null, 204);
});

app.get("/stories/:book/:language/feedback", async c => {
  const id = reader(c);
  return c.json({ feedback: id && await readFeedback(c.env.DB, id, storyId(c.req.param("book"), c.req.param("language"))) }, 200, { "cache-control": "no-store" });
});
app.put("/stories/:book/:language/feedback", small, async c => {
  const { book, language } = c.req.param(), feedback = parseFeedback(await readJson(c));
  if (typeof feedback === "string") return c.json(error("bad_feedback", feedback), 400);
  if (!(await playable(c, book, language))) return c.json(error("not_found", "We don't have that story."), 404);
  const user = await person(c);
  if (!user) return checkNeeded(c);
  await saveFeedback(c.env.DB, user, storyId(book, language), feedback);
  return c.json({ feedback });
});
app.post("/books/:book/clicks", small, async c => {
  const body = (await readJson(c)) as { target?: unknown; language?: unknown } | null | undefined, book = c.req.param("book");
  if (!isTarget(body?.target) || typeof body.language !== "string" || !findLanguage(body.language)) return c.json(error("bad_click", "Unknown link."), 400);
  const found = await findBook(c.env.DB, book);
  if (!found || "rejected" in found) return c.json(error("not_found", "We don't have that book."), 404);
  const user = await person(c);
  if (!user) return checkNeeded(c);
  await saveClick(c.env.DB, user, book, body.language, body.target);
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
    return c.json({ providerMode, estimate: cost, ...(await startStory(c.env, book, language, { rerun: c.req.query("rerun") === "yes", takeover: c.req.query("takeover") === "yes", fresh: c.req.query("fresh") === "yes", review: c.req.query("review") === "yes" })) }, 202);
  } catch (e) {
    if (e instanceof Fatal) return c.json(error("cannot_generate", e.message), 422);
    throw e;
  }
});
app.post("/admin/narrators/:author/:frame", async c => {
  const { author, frame } = c.req.param(), providerMode = c.env.PROVIDER_MODE ?? "mock";
  if (!FRAMES.includes(frame as Frame)) return c.json(error("not_found", "No such frame."), 404);
  const neurons = frameCost(author, frame as Frame);
  if (c.req.query("confirm") !== "yes") return c.json({ providerMode, neurons });
  try {
    return c.json({ providerMode, neurons, key: await drawFrame(c.env, author, frame as Frame, Number(c.req.query("seed")) || 7, c.req.query("closed")) });
  } catch (e) {
    if (e instanceof Fatal || e instanceof Paused) return c.json(error("cannot_generate", e.message), 422);
    throw e;
  }
});
app.put("/admin/narrators/:author", small, async c => {
  const body = await readJson(c);
  try { await useNarrator(c.env.DB, c.req.param("author"), body === undefined ? {} : body); return c.body(null, 204); } catch (e) {
    if (e instanceof Fatal) return c.json(error("bad_request", e.message), 400);
    throw e;
  }
});
// The text of a story, for a person to correct and approve before anything is recorded.
const page = bodyLimit({ maxSize: 32_768, onError: c => c.json(error("too_large", "That's too long."), 413) });
app.get("/admin/reviews", async c => c.json({ reviews: await listReviews(c.env) }, 200, fresh));
app.get("/admin/reviews/:id", async c => {
  const r = await readReview(c.env, c.req.param("id"));
  return r ? c.json(r, 200, fresh) : c.json(error("not_found", "There is no text to check for that story."), 404, fresh);
});
const reviewing = async (c: Context<{ Bindings: Env }>, work: (id: string, body: Record<string, unknown>) => Promise<unknown>) => {
  const body = await readJson(c), id = c.req.param("id")!;
  if (typeof body !== "object" || body === null || Array.isArray(body)) return c.json(error("bad_request", "Send JSON."), 400);
  try { return c.json((await work(id, body as Record<string, unknown>)) as object); } catch (e) {
    if (e instanceof Fatal || e instanceof Paused) return c.json(error("cannot_change", e.message), 422);
    if (e instanceof NotCharged) return c.json(error("busy", "The writing service is busy. Try again in a minute."), 503);
    throw e;
  }
};
app.put("/admin/reviews/:id", page, c => reviewing(c, (id, b) => changeDraft(c.env, id, b.version, b.change)));
app.post("/admin/reviews/:id/rewrite", page, c => reviewing(c, (id, b) => rewrite(c.env, id, b)));
app.post("/admin/reviews/:id/approve", page, c => reviewing(c, (id, b) => approve(c.env, id, b.version)));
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
