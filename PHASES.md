# Build phases

## Phase 0: Prove the risky parts
Small throwaway scripts, no app yet.
- Sarvam: one LLM call, one translation, TTS in Hindi and one more language.
- Workers AI: an author character from a public-domain portrait, then the same
  character in 3 scenes.
- Check current free limits, whether R2 needs payment details, and whether a
  Workflow step survives the 10 ms CPU limit.
Checks: audio and images saved for me to review; a short findings note with cost
per book and per language. Fallbacks if needed: KV (1 GB, 1,000 writes/day) for
files; a local worker on my laptop that pulls queued jobs.

## Phase 1: Skeleton
- Repo, Worker API, React app, D1 schema and migrations, storage interface, mock
  providers, one-command local run, deploy to workers.dev.
- Tables: authors, books, genres, stories, scenes, flashcards, users, requests,
  jobs, notifications, feedback, link_clicks, usage.
Checks: deployed page reads a book from D1 through the API.

## Phase 2: One story, end to end (demo-able from here)
- Pipeline for one public-domain book in one language: ingest -> chunk ->
  extract events and characters -> story bible -> master script as scenes ->
  fact-check against the bible -> images -> TTS -> manifest.json.
- Story: first person as the author, 8-12 minutes, keeping the main arc, key
  characters, turning points, emotion and the author's tone. Plus a
  spoiler-free 2-minute teaser. At most 30 scene images.
- Author: recognisable 2D animated character from a public-domain portrait
  (store source and license), suitable stock voice.
- Player: audio synced scenes, pan/zoom, crossfades, subtitles, play/pause/seek,
  scene list, author with audio-driven mouth, blinking and head movement. No
  server-side video rendering.
Checks: I watch the full story on my phone; rerunning the pipeline costs nothing.

## Phase 3: Library
- Browse by genre, filter by original language, search, book page.
- Seed candidates (verify rights and source): Godaan, Gora, Devdas, Anandamath,
  Pride and Prejudice.
Checks: rights check rejects an in-copyright book in a test.

## Phase 4: All languages
- Every language bulbul:v4-flash supports plus English, listed in config.
- Translate narration, subtitles, titles and teaser; reuse images; new audio
  timings per language. Generate on first request, cache, show progress.
Checks: the same story plays in 3 languages; a repeat request makes no API call.

## Phase 5: End screen
In this order:
- Flashcards: question about a popular reading on the front, answers with
  reasoning on the back, flip to view, answering optional, translated.
- Feedback (skippable): 1-5 stars, "Did this make you want to read the book?"
  (yes/maybe/no), optional comment; one editable entry per user per story.
  Admin view of ratings and intent by book and language.
- Read the book: Amazon and Flipkart buttons, plus the free source. Use a
  stored verified link, otherwise a search URL with encoded title, author and
  language (https://www.amazon.in/s?k= , https://www.flipkart.com/search?q=).
  New tab, count clicks, no scraping or prices.
Checks: feedback and clicks appear in the admin view.

## Phase 6: On-demand books
- Empty search shows "Request this book" (title, author, language).
- Match existing books and pending requests, then check rights and source text.
  If it fails, say why.
- If accepted: "We're creating your story. You can leave this page; we'll notify
  you when it's done."
- "My requests": queued, checking, writing, illustrating, narrating, delayed,
  ready, failed.
- Notify all requesters in-app (bell, unread count) and by Web Push; ask for
  permission only after a request. The notification opens the story. No email.
- Turnstile, per-user limits, retries.
Checks: request a new book, close the tab, get notified; a simulated quota
exhaustion resumes without redoing finished stages.

## Phase 7: Demo polish
- Pre-generate 3-5 books, the showcase one in 3 languages, spread over several
  days for image quota.
- Empty and error states, accessibility, README, architecture diagram, 3-minute
  demo script with one live on-demand request.
Checks: a fresh clone runs with one command; the demo works end to end.

## Phase 8: Accounts (added 25 Dec 2026)
- Optional sign-in with Google. Guests keep everything they can do now.
- Email and password next to Google, with a recovery code instead of email.
- A guest's requests, news, feedback and devices move into the account.
- Sessions in D1 as hashes, 30 days, ended by signing out. Delete my account.
- Admin pages open for listed emails; the token stays for scripts.
- A pretend account in sample mode; no sign-in on the live site without keys.
Checks: tests for sign-in, sessions, moving, deletion and admin access; with
keys, a real Google sign-in on the live site and on a second device.

## Phase 9: More of Sarvam (added 26 Dec 2026)
In four steps, each approved, built and checked by itself:
1. Story quality: Saaras times the subtitles, Prism and a Token Factory model compare every scene with the book, Document AI reads chapters nobody has proofread.
2. Reading plan with Cowork (Managed Agents): the book's own chapters split over the days the reader has.
3. A short trailer in every language with Content Studio, preset voice only.
4. Dictate for spoken feedback and a voice agent to talk about the book, both with short time limits. Needs the Turnstile keys.
Check for step 1: tests for each part and its failure, the sample version runs all of them, nothing spent.
Check for step 2: every chapter is in a plan once and in order whatever the agent answers, questions pass their checks, links come only from the stored source, no live call without a known price, the screen works on a phone with its loading, failed and offline states, nothing spent.
Check for step 3: a preset voice and never a clone, priced before it starts, never paid twice, public only when a person publishes it, plays on a phone.
Check for step 4: daily limits hold for one person and for everyone, priced before it starts, recordings and spoken words not stored by us, no key in the browser, the agent offered only for books it has read, the screens work on a phone with a blocked microphone, a dropped call and no connection, nothing spent.

## Phase 10: Talk to the author (added 26 Dec 2026)
- From the book page or the end screen, chat with an AI portrayal of the author
  about the story, fan theories and imagined endings, in the reader's language.
- One profile per author, drafted from stored public-domain writings, every line
  with its source, approved by a person at /review.
- Every answer is based on passages looked up for it. Invented quotations are
  held back in code; claims about letters or events are checked before saving.
- Always "AI portrayal, not the author's real words". Endings are marked
  "Imagined ending". Nothing hateful, no present-day politics or living people.
- Streaming, starter questions, replies read aloud on tap, optional dictation.
- Short history with running notes, capped replies, daily limits, own total
  limit of Rs 150. People can delete their conversations.
Checks: answers name passages; it refuses to make up a quote; it stays in
character in 3 languages; the limits hold for messages sent at once; deleting
removes text and sound; mock mode spends nothing.
