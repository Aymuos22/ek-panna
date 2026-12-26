import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { findLanguage } from "../shared/languages.ts";
import type { AccountState, ApiError, Book, BookDetails, Config, Health } from "../shared/api.ts";
import { SAMPLE_PERSON, SESSION_DAYS, askGoogle, deleteAccount, googleAddress, randomToken, readAccount, signIn, signInWith, signOut, whoIs } from "./accounts.ts";
import { findBook, listBooks } from "./books.ts";
import { answer as answerChat, chatOffer, deleteChat, deleteChats, ownChat, parseSay, readChat, readVoice, speakMessage, startChat } from "./chat.ts";
import { changeProfile, corpusState, finishIndex, indexPart, listProfiles, readProfile, writeProfile } from "./chat-setup.ts";
import { isTarget, parseFeedback, readFeedback, report, saveClick, saveFeedback } from "./feedback.ts";
import { createProviders } from "./providers/index.ts";
import { Fatal, NotCharged, Paused } from "./pipeline/errors.ts";
import { estimate, isSample, progress, readManifest, runDetails, startStory, storyId, storyLanguages } from "./stories.ts";
import { isHuman, passesTurnstile, rememberHuman, turnstileKeys } from "./human.ts";
import { listNotifications, markRead, parseSubscription, pushKeys, saveSubscription } from "./notify.ts";
import { type Outcome, findCandidates, listRequests, requestBook, requestStory } from "./requests.ts";
import { FRAMES, type Frame, drawFrame, frameCost, useNarrator } from "./narrators.ts";
import { approve, changeDraft, compare, listReviews, readReview, rewrite } from "./reviews.ts";
import { loginFor, mayTry, passwordSignIn, recover, replaceCode, signUp } from "./passwords.ts";
import { isKey, loginOf } from "../shared/password.ts";
import { planOptions, readPlan, startPlan } from "./plans.ts";
import { type Clip, makeTrailer, publishTrailer, readTrailer, trailerLanguages, trailerState, useSmallerAudio } from "./trailers.ts";
import { R2FileStore } from "./storage.ts";
import { type Refusal, dictate, openTalk, talkKnowledge, talkOffer } from "./voice.ts";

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
  return c.json<BookDetails>({ book: found.book, languages: await storyLanguages(c.env, found.book.id), sample: isSample(c.env), trailers: await trailerLanguages(c.env.DB, found.book.id) });
});
app.get("/trailers/:book/:language", async c => {
  const found = await findBook(c.env.DB, c.req.param("book")), trailer = found && "book" in found ? await readTrailer(c.env, found.book, c.req.param("language")) : null;
  return trailer ? c.json(trailer) : c.json(error("not_found", "We don't have that trailer."), 404);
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
// Someone who signs in has a session instead, and their account's ID is used.
const READER = "reader", SESSION = "session";
type Ctx = Context<{ Bindings: Env }>;
const guestId = (c: Ctx) => { const id = getCookie(c, READER); return id && /^[0-9a-f-]{36}$/.test(id) ? id : null; };
const who = (c: Ctx) => whoIs(c.env.DB, getCookie(c, SESSION), guestId(c));
const reader = async (c: Ctx) => (await who(c))?.id ?? null;
/** The visitor, if they passed a bot check in the last hour. The app answers "check_needed" with a check and tries again. */
const person = async (c: Ctx) => { const id = await reader(c); return id && await isHuman(c.env.DB, id) ? id : null; };
const checkNeeded = (c: Context) => c.json(error("check_needed", "Please confirm you're a person."), 403);
/** Lax: other websites can link here, but nothing they send carries the cookie. */
const cookie = (c: Context, path: string) => ({ path, httpOnly: true, sameSite: "Lax", secure: new URL(c.req.url).protocol === "https:" }) as const;
async function readerOrNew(c: Ctx) {
  const known = await who(c);
  if (known?.signedIn) return known.id;
  const id = known?.id ?? crypto.randomUUID();
  setCookie(c, READER, id, { ...cookie(c, "/api"), maxAge: 365 * 86_400 });
  return id;
}
/** Requiring JSON means another website's form cannot post here. */
const small = bodyLimit({ maxSize: 4_096, onError: c => c.json(error("too_large", "That's too long."), 413) });
const readJson = async (c: Context): Promise<unknown> =>
  c.req.header("content-type")?.startsWith("application/json") ? c.req.json().catch(() => undefined) : undefined;
/** The book, if we may use it and its story can be played in this language. */
const playable = async (c: Context<{ Bindings: Env }>, book: string, language: string) => {
  const found = await findBook(c.env.DB, book);
  return found && "book" in found && found.book.stories.some(s => s.language === language) ? found.book : null;
};

app.get("/config", c => c.json<Config>({ sample: isSample(c.env), turnstileKey: turnstileKeys(c.env)?.site ?? null, pushKey: pushKeys(c.env)?.publicKey ?? null }));
app.post("/verify", small, async c => {
  const { token } = ((await readJson(c)) ?? {}) as { token?: unknown };
  if (!(await passesTurnstile(c.env, token))) return c.json(error("check_failed", "We couldn't confirm that you're a person."), 403);
  await rememberHuman(c.env.DB, await readerOrNew(c));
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
app.get("/requests", async c => { const id = await reader(c); return c.json({ requests: id ? await listRequests(c.env, id) : [] }, 200, fresh); });
app.get("/notifications", async c => { const id = await reader(c); return c.json(id ? await listNotifications(c.env.DB, id) : { unread: 0, items: [] }, 200, fresh); });
app.put("/notifications/read", small, async c => {
  const id = await reader(c), { bookId, language } = ((await readJson(c)) ?? {}) as { bookId?: unknown; language?: unknown };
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
  const id = await reader(c);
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
const recording = bodyLimit({ maxSize: 1_000_000, onError: c => c.json(error("too_large", "That recording is too big."), 413) });
const refuse = (c: Context, r: Refusal) => c.json(error(r.refused, r.message), r.refused === "limit" ? 429 : r.refused === "unclear" ? 422 : 503, fresh);
/** What browsers record in. Another website's form can't send any of these. */
const SPOKEN = new Set(["audio/webm", "audio/mp4", "audio/ogg"]);
app.post("/stories/:book/:language/dictate", recording, async c => {
  const { book, language } = c.req.param(), contentType = (c.req.header("content-type") ?? "").split(";")[0]!.trim();
  if (!SPOKEN.has(contentType)) return c.json(error("bad_request", "Send a recording."), 400);
  if (!(await playable(c, book, language))) return c.json(error("not_found", "We don't have that story."), 404);
  const user = await person(c);
  if (!user) return checkNeeded(c);
  const data = new Uint8Array(await c.req.arrayBuffer());
  if (!data.length) return c.json(error("bad_request", "The recording is empty."), 400);
  const r = await dictate(c.env, user, { data, contentType });
  return "refused" in r ? refuse(c, r) : c.json(r, 200, fresh);
});
app.get("/stories/:book/:language/talk", async c => {
  const { book, language } = c.req.param(), found = await playable(c, book, language), offer = found && talkOffer(c.env, found);
  return offer ? c.json(offer, 200, fresh) : c.json(error("not_found", "There is no conversation about that book."), 404);
});
app.post("/stories/:book/:language/talk", small, async c => {
  const { book, language } = c.req.param(), found = await playable(c, book, language);
  if ((await readJson(c)) === undefined) return c.json(error("bad_request", "Send JSON."), 400);
  if (!found || !talkOffer(c.env, found)) return c.json(error("not_found", "There is no conversation about that book."), 404);
  const user = await person(c);
  if (!user) return checkNeeded(c);
  const r = await openTalk(c.env, user);
  return "refused" in r ? refuse(c, r) : c.json(r, 200, fresh);
});
// Talk to the author. A chat belongs to whoever began it; for anyone else it doesn't exist.
const noChat = (c: Context) => c.json(error("not_found", "We don't have that conversation."), 404, fresh);
const usable = async (c: Ctx, id: string) => { const found = await findBook(c.env.DB, id); return found && "book" in found ? found.book : null; };
app.get("/books/:book/chat", async c => {
  const book = await usable(c, c.req.param("book")), offer = book && await chatOffer(c.env, book, await reader(c), await mayPreview(c));
  return offer ? c.json(offer, 200, fresh) : c.json(error("not_found", "You can't talk to this author yet."), 404, fresh);
});
app.post("/books/:book/chat", small, async c => {
  const { language } = ((await readJson(c)) ?? {}) as { language?: unknown }, book = await usable(c, c.req.param("book"));
  if (typeof language !== "string") return c.json(error("bad_request", "Choose a language."), 400);
  const user = await person(c);
  if (!user) return checkNeeded(c);
  const r = book && await startChat(c.env, book, user, language, await mayPreview(c));
  return !r ? noChat(c) : "refused" in r ? refuse(c, r) : c.json(r, 201, fresh);
});
app.post("/chats/dictate", recording, async c => {
  const contentType = (c.req.header("content-type") ?? "").split(";")[0]!.trim();
  if (!SPOKEN.has(contentType)) return c.json(error("bad_request", "Send a recording."), 400);
  const user = await person(c);
  if (!user) return checkNeeded(c);
  const data = new Uint8Array(await c.req.arrayBuffer());
  if (!data.length) return c.json(error("bad_request", "The recording is empty."), 400);
  const r = await dictate(c.env, user, { data, contentType }, "chat dictate");
  return "refused" in r ? refuse(c, r) : c.json(r, 200, fresh);
});
app.get("/chats/:id", async c => { const user = await reader(c), chat = user && await readChat(c.env, user, c.req.param("id")); return chat ? c.json(chat, 200, fresh) : noChat(c); });
app.delete("/chats", small, async c => {
  const user = await reader(c);
  if ((await readJson(c)) === undefined) return c.json(error("bad_request", "Send JSON."), 400);
  if (user) await deleteChats(c.env, user);
  return c.body(null, 204);
});
app.delete("/chats/:id", small, async c => {
  const user = await reader(c);
  if ((await readJson(c)) === undefined) return c.json(error("bad_request", "Send JSON."), 400);
  if (user) await deleteChat(c.env, user, c.req.param("id"));
  return c.body(null, 204);
});
/** Lets work go on after the answer has been sent. Tests have no such thing. */
const later = (c: Context) => (work: Promise<unknown>) => { try { c.executionCtx.waitUntil(work); } catch { /* it goes on by itself */ } };
app.post("/chats/:id/messages", small, async c => {
  const say = parseSay(c.env, await readJson(c));
  if (!say) return c.json(error("bad_request", "Write a message of up to 500 characters."), 400);
  const user = await person(c);
  if (!user) return checkNeeded(c);
  const chat = await ownChat(c.env.DB, user, c.req.param("id")), book = chat && await usable(c, chat.bookId);
  const r = chat && book && await answerChat(c.env, user, chat, book, say, await mayPreview(c), later(c));
  if (!r) return noChat(c);
  return "refused" in r ? refuse(c, r) : new Response(r, { headers: { ...fresh, "content-type": "application/x-ndjson; charset=utf-8", "x-content-type-options": "nosniff" } });
});
const VOICE = "/chats/:id/messages/:message{[0-9]{1,15}}/voice";
app.post(VOICE, small, async c => {
  if ((await readJson(c)) === undefined) return c.json(error("bad_request", "Send JSON."), 400);
  const user = await person(c);
  if (!user) return checkNeeded(c);
  const r = await speakMessage(c.env, user, c.req.param("id"), Number(c.req.param("message")));
  return !r ? noChat(c) : "refused" in r ? refuse(c, r) : c.json(r, 200, fresh);
});
app.get(VOICE, async c => {
  const user = await reader(c), file = user && await readVoice(c.env, user, c.req.param("id"), Number(c.req.param("message")));
  return file ? new Response(file.body, { headers: { "content-type": file.contentType, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } }) : noChat(c);
});
const noPlan = (c: Context) => c.json(error("not_found", "We don't have that reading plan."), 404);
app.get("/stories/:book/:language/plans", async c => {
  const { book, language } = c.req.param(), found = await playable(c, book, language);
  return found ? c.json(await planOptions(c.env, found, language), 200, fresh) : noPlan(c);
});
app.get("/stories/:book/:language/plans/:days{[0-9]{1,2}}", async c => {
  const { book, language, days } = c.req.param(), found = await playable(c, book, language), plan = found && await readPlan(c.env, found, language, Number(days));
  return plan ? c.json(plan, 200, fresh) : noPlan(c);
});
const makePlan = async (c: Ctx) => {
  const { book, language, days } = c.req.param() as Record<string, string>, found = await playable(c, book!, language!);
  if (!found) return noPlan(c);
  const r = await startPlan(c.env, found, language!, Number(days));
  return "refused" in r ? c.json(error(r.refused, r.message), r.refused === "limit" ? 429 : r.refused === "not_found" ? 404 : 503) : c.json(r, 202);
};
app.post("/stories/:book/:language/plans/:days{[0-9]{1,2}}", small, async c => ((await person(c)) ? makePlan(c) : checkNeeded(c)));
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
// Signing in is optional. The answer from Google must match a cookie set here, so nobody can be signed in to someone else's account.
const SIGN_IN = "signin", CALLBACK = "/api/auth/google/callback";
const callback = (c: Context) => new URL(CALLBACK, c.req.url).href;
const guestOf = async (c: Ctx) => { const now = await who(c); return now && !now.signedIn ? now.id : null; };
/** Swaps the guest cookie, or another account's session, for the new session. */
async function enter(c: Ctx, token: string) {
  const now = await who(c), old = getCookie(c, SESSION);
  if (now?.signedIn && old) await signOut(c.env.DB, old, now.id, null);
  setCookie(c, SESSION, token, { ...cookie(c, "/api"), maxAge: SESSION_DAYS * 86_400 });
  deleteCookie(c, READER, cookie(c, "/api"));
}
app.get("/auth/google", c => {
  const how = signInWith(c.env);
  if (!how) return c.json(error("not_available", "Signing in isn't available right now."), 404);
  const state = randomToken(), nonce = randomToken();
  setCookie(c, SIGN_IN, `${state}.${nonce}`, { ...cookie(c, "/api/auth"), maxAge: 600 });
  c.header("cache-control", "no-store");
  return c.redirect(how.kind === "google" ? googleAddress(how.id, callback(c), state, nonce) : `${CALLBACK}?${new URLSearchParams({ code: "sample", state })}`);
});
app.get("/auth/google/callback", async c => {
  const how = signInWith(c.env), { code, state } = c.req.query(), [wanted, nonce] = (getCookie(c, SIGN_IN) ?? "").split(".");
  deleteCookie(c, SIGN_IN, cookie(c, "/api/auth"));
  c.header("cache-control", "no-store");
  if (!how || !wanted || !nonce || state !== wanted) return c.redirect("/account?signin=failed");
  if (c.req.query("error") === "access_denied") return c.redirect("/account?signin=cancelled");
  if (!code) return c.redirect("/account?signin=failed");
  try {
    const them = how.kind === "google" ? await askGoogle(how, code, callback(c), nonce) : SAMPLE_PERSON;
    await enter(c, await signIn(c.env.DB, them, await guestOf(c)));
    return c.redirect("/account");
  } catch (e) {
    console.warn(JSON.stringify({ signIn: (e as Error).message }));
    return c.redirect("/account?signin=failed");
  }
});
app.get("/account", async c => {
  const me = await who(c);
  return c.json<AccountState>({ signIn: signInWith(c.env)?.kind ?? null, password: turnstileKeys(c.env) !== null, account: me?.signedIn ? await readAccount(c.env, me.id) : null }, 200, fresh);
});
// Email and password. The bot check and the count of tries both stand in the way of guessing.
type Typed = { login: string; key: string; body: Record<string, unknown> };
async function typed(c: Ctx, countLogin: boolean): Promise<Typed | Response> {
  const body = ((await readJson(c)) ?? {}) as Record<string, unknown>, login = loginOf(body.email);
  if (!login || !isKey(body.key)) return c.json(error("bad_request", "Type an email address and a password."), 400);
  if (!(await person(c))) return checkNeeded(c);
  if (!(await mayTry(c.env.DB, countLogin ? login : null, c.req.header("cf-connecting-ip") ?? "local"))) return tooMany(c);
  return { login, key: body.key, body };
}
const tooMany = (c: Context) => c.json(error("limit", "Too many tries. Please wait 15 minutes and try again."), 429);
app.post("/account/sign-up", small, async c => {
  const t = await typed(c, false);
  if (t instanceof Response) return t;
  const made = await signUp(c.env.DB, t.login, t.key, await guestOf(c));
  if (!made) return c.json(error("taken", "That email address already has an account here. Sign in instead."), 409);
  await enter(c, made.token);
  return c.json({ recovery: made.recovery }, 201, fresh);
});
app.post("/account/sign-in", small, async c => {
  const t = await typed(c, true);
  if (t instanceof Response) return t;
  const token = await passwordSignIn(c.env.DB, t.login, t.key, await guestOf(c));
  if (!token) return c.json(error("wrong", "That email address and password don't match."), 401);
  await enter(c, token);
  return c.body(null, 204);
});
app.post("/account/recover", small, async c => {
  const t = await typed(c, true);
  if (t instanceof Response) return t;
  const { code } = t.body, made = typeof code === "string" && code.length <= 100 ? await recover(c.env.DB, t.login, code, t.key, await guestOf(c)) : null;
  if (!made) return c.json(error("wrong", "That email address and recovery code don't match."), 401);
  await enter(c, made.token);
  return c.json({ recovery: made.recovery }, 200, fresh);
});
app.post("/account/recovery-code", small, async c => {
  const me = await who(c), login = me?.signedIn ? await loginFor(c.env.DB, me.id) : null, { key } = ((await readJson(c)) ?? {}) as { key?: unknown };
  if (!login) return c.json(error("signed_out", "Please sign in with your password first."), 401);
  if (!isKey(key)) return c.json(error("bad_request", "Type your password."), 400);
  if (!(await mayTry(c.env.DB, login, c.req.header("cf-connecting-ip") ?? "local"))) return tooMany(c);
  const recovery = await replaceCode(c.env.DB, login, key);
  return recovery ? c.json({ recovery }, 200, fresh) : c.json(error("wrong", "That password isn't right."), 401);
});
app.post("/account/sign-out", small, async c => {
  const me = await who(c), session = getCookie(c, SESSION), body = (await readJson(c)) as { endpoint?: unknown } | null | undefined;
  if (body === undefined) return c.json(error("bad_request", "Send JSON."), 400);
  if (me?.signedIn && session) await signOut(c.env.DB, session, me.id, body?.endpoint);
  deleteCookie(c, SESSION, cookie(c, "/api"));
  return c.body(null, 204);
});
app.post("/account/delete", small, async c => {
  const me = await who(c);
  if ((await readJson(c)) === undefined) return c.json(error("bad_request", "Send JSON."), 400);
  if (!me?.signedIn) return c.json(error("signed_out", "Please sign in again first."), 401);
  await deleteChats(c.env, me.id); // the recordings are not in the database
  await deleteAccount(c.env.DB, me.id);
  deleteCookie(c, SESSION, cookie(c, "/api"));
  return c.body(null, 204);
});

// Only generated media is public. Keys are content hashes, so files never change.
app.get("/files/media/:key{[0-9a-f]{64}}", async c => {
  const file = await new R2FileStore(c.env.FILES).get(`media/${c.req.param("key")}`);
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

// Generation can cost money: local development, the admin token, or an account listed in ADMIN_EMAILS.
app.use("/admin/*", async (c, next) => {
  const token = (c.env as { ADMIN_TOKEN?: string }).ADMIN_TOKEN;
  const allowed = import.meta.env.DEV || (token && c.req.header("authorization") === `Bearer ${token}`) || await isAdmin(c);
  if (!allowed) return c.notFound();
  await next();
});
/** An admin can talk to an author whose profile still waits for approval. */
async function mayPreview(c: Ctx): Promise<boolean> {
  const me = await who(c);
  return !!me?.signedIn && (await readAccount(c.env, me.id))?.admin === true;
}
/** Changes must be JSON, which another website cannot send with the cookie. */
export async function isAdmin(c: Ctx): Promise<boolean> {
  if (c.req.method !== "GET" && !c.req.header("content-type")?.startsWith("application/json")) return false;
  const me = await who(c);
  return !!me?.signedIn && (await readAccount(c.env, me.id))?.admin === true;
}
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
app.post("/admin/stories/:book/:language/plans/:days{[0-9]{1,2}}", makePlan);
const trailer = async (c: Context<{ Bindings: Env }>, work: (book: Book, language: string) => Promise<object>) => {
  const { book, language } = c.req.param() as { book: string; language: string }, found = await findBook(c.env.DB, book);
  if (!found || "rejected" in found) return c.json(error("not_found", "We don't have that book."), 404);
  try { return c.json({ providerMode: c.env.PROVIDER_MODE ?? "mock", ...(await work(found.book, language)) }, 200, fresh); } catch (e) {
    if (e instanceof Fatal || e instanceof Paused || e instanceof NotCharged) return c.json(error("cannot_generate", e.message), 422);
    throw e;
  }
};
app.get("/admin/trailers/:book/:language", c => trailer(c, (b, l) => trailerState(c.env, b, l)));
/** Without confirm it only says what the trailer would cost. */
app.post("/admin/trailers/:book/:language", small, c => trailer(c, async (b, l) => {
  const { confirm, again, clips } = ((await readJson(c)) ?? {}) as { confirm?: unknown; again?: unknown; clips?: Clip[] };
  if (clips !== undefined && !Array.isArray(clips)) throw new Fatal("clips is a list");
  return confirm === true ? makeTrailer(c.env, b, l, { clips, again: again === true }) : trailerState(c.env, b, l, clips);
}));
app.put("/admin/trailers/:book/:language/audio", recording, async c => {
  if (c.req.header("content-type") !== "audio/mp4") return c.json(error("bad_request", "Send the recording as audio/mp4."), 400); // another website's form can't send this
  return trailer(c, async (b, l) => { await useSmallerAudio(c.env, b, l, new Uint8Array(await c.req.arrayBuffer())); return { state: "check" }; });
});
app.post("/admin/trailers/:book/:language/publish", small, c => trailer(c, async (b, l) => {
  if (!(await publishTrailer(c.env, b, l))) throw new Fatal("There is no finished trailer to publish");
  return { state: "ready" };
}));
/** What the voice agent may know about a book, as a file for its knowledge base. */
app.get("/admin/talk/:book", async c => {
  const found = await findBook(c.env.DB, c.req.param("book")), text = found && "book" in found ? await talkKnowledge(c.env, found.book) : null;
  return text ? c.json({ title: (found as { book: Book }).book.title, text }, 200, fresh) : c.json(error("not_found", "That story isn't ready yet."), 404);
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
app.post("/admin/reviews/:id/compare", page, c => reviewing(c, (id, b) => compare(c.env, id, b)));
app.post("/admin/reviews/:id/approve", page, c => reviewing(c, (id, b) => approve(c.env, id, b.version)));
// What an author's answers rest on, and how the author speaks. Nothing is spent without confirm.
const setUp = async (c: Context<{ Bindings: Env }>, work: () => Promise<object>) => {
  try { return c.json({ providerMode: c.env.PROVIDER_MODE ?? "mock", ...(await work()) }, 200, fresh); } catch (e) {
    if (e instanceof Fatal || e instanceof Paused) return c.json(error("cannot_generate", e.message), 422);
    if (e instanceof NotCharged) return c.json(error("busy", e.message), 503);
    throw e;
  }
};
const CORPUS = "/admin/chat/:corpus{(?:book|author):[a-z0-9-]+}";
app.get(CORPUS, c => setUp(c, () => corpusState(c.env, c.req.param("corpus"))));
app.post(`${CORPUS}/finish`, c => setUp(c, () => finishIndex(c.env, c.req.param("corpus"))));
app.post(`${CORPUS}/:part{[0-9]{1,3}}`, c => setUp(c, () => {
  if (c.req.query("confirm") !== "yes") throw new Fatal("Add confirm=yes to spend this");
  return indexPart(c.env, c.req.param("corpus"), Number(c.req.param("part")));
}));
app.get("/admin/profiles", async c => c.json(await listProfiles(c.env.DB), 200, fresh));
app.get("/admin/profiles/:id", async c => { const p = await readProfile(c.env.DB, c.req.param("id")); return p ? c.json(p, 200, fresh) : c.json(error("not_found", "There is no profile of that author."), 404, fresh); });
app.post("/admin/profiles/:id/write", c => setUp(c, () => {
  if (c.req.query("confirm") !== "yes") throw new Fatal("Add confirm=yes to spend this");
  return writeProfile(c.env, c.req.param("id"), Number(c.req.query("again")) || 0);
}));
app.put("/admin/profiles/:id", page, c => reviewing(c, (id, b) => changeProfile(c.env.DB, id, b)));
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
