# Progress

## Phase 0: Prove the risky parts - PARTIAL, live checks deferred
Done
- Current limits and prices read from the docs: `spikes/FINDINGS.md`.
- Scripts for Sarvam, images and Workflow CPU probes, run in mock mode only.
- Guard tests: mock default, spend cap, cache, chunking.
- Public-domain text and portrait for Godaan / Premchand: `spikes/input/SOURCES.md`.

Not done
- No real audio or images, no measured cost, no deployed 10 ms CPU test.

## Phase 1: Skeleton - PARTIAL, deployment deferred
Done
- One Worker serves the Hono API (`/api/health`, `/api/books`, `/api/books/:id`) and the React app.
- D1 migration with all 13 tables, including rights evidence on books. Sample book: Godaan.
- `FileStore` (KV and in-memory) and provider interfaces with offline mocks. `live` mode is refused.
- `npm start` installs, migrates, seeds and runs. `npm test`, `npm run typecheck`, `npm run build`.

Verified
- 13 tests pass; types and build are clean.
- A clean copy of the repo started with `npm start` and served Godaan from local D1.
- At 375 px: ready, loading, empty and error states, and "Try again", with no sideways scrolling.

Not done
- The deployed-page check. It needs a Cloudflare login. There is no deploy script yet.

## Phase 2: One story, end to end - PARTIAL, real generation deferred
Done
- Pipeline: ingest, chunk, extract, bible, script, fact-check, images, audio, manifest. Each unit has its own
  job row and saved result. A thin Workflow runs it, and the functions do not depend on Workflows.
- Grounding: citations must appear word for word in the source; quotation marks must hold source text; then an
  LLM fact-check, with one rewrite allowed.
- Guards: provider cache, 10,000 neurons/day, Rs 60 per story, 30 pictures, estimate before each run.
- Player: scenes, pan and zoom, crossfade, subtitles, seek, scene list, teaser, narrator with audio-driven mouth.
- Hand-written sample script from chapter 1 of Godaan, shown as a sample version.
- `npm run generate -- godaan hi-IN [--yes] [--rerun]`. `npm run dev` makes the sample story by itself.

Verified
- 35 tests pass; types and build are clean.
- Killed every server process during image 4 and restarted: it finished, repeating only the unit in progress.
- A full rerun made no provider calls.
- Played all 8 scenes at 375 px in desktop Chrome; tested pause, seek, replay, teaser and a failed audio load.
- In a production build, generation endpoints return 404 without ADMIN_TOKEN.

Not done
- The real 8-12 minute story and 2-minute teaser. The sample is 1:29 and 0:09.
- The author character from the portrait, and a voice chosen by listening. The narrator is a drawing in code.
- Watching on a real phone, and the 10 ms CPU limit once deployed.
- Live providers, including fetching all 36 chapters of Godaan.

## Phase 3: Library - PARTIAL, live stories deferred
Done
- Five books: Godaan, Gora, Devdas, Anandamath, Pride and Prejudice. Each has a cover, genre and stored rights evidence.
- Rights check in code (original language, author's death + 60 years in Indian time, translator). It runs when a
  book is added, on every read, and before any estimate or generation.
- Library page: search with other spellings and scripts, genre and language filters, shareable address. Book pages.
- `npm run sources` downloads each book's full text once, slowly, and checks it: `catalog/sources.json`.

Verified
- 64 tests pass; types and build are clean.
- An in-copyright book (Swami and Friends) cannot be added. Forced into the database, it stays hidden,
  unplayable and ungenerated.
- At 375 px: search, no match, both filters, a shared address, Back, and an unknown book.
- Full texts, no missing or short chapters: Godaan 36 chapters, Gora 77, Devdas 16,
  Anandamath 46, Pride and Prejudice 61. The lowest Wikisource proofreading grade is 3, "proofread".

Not done
- Only Godaan has a story to play. The other four need live generation.
- The narrator drawing exists for Premchand only.
- The app does not yet fetch full texts itself; that comes with the live providers.

## Phase 4: All languages - PARTIAL, live translation deferred
Done
- 11 languages in `src/shared/languages.ts`; a stock voice per language and narrator gender in `src/worker/voices.ts`.
- The original-language story is the master. Another language translates its title, scenes and teaser, then records
  new audio with its own subtitle times. The script and pictures are never made again.
- Checks on every translation: right script, length, numbers kept, not left untranslated. One retry in a plainer
  style, then the job stops with a reason.
- A language is made on first request. Requests at the same time share one run. If the original is missing, it is
  made first and then starts everything waiting for it.
- Progress page with the current step, a bar, daily-limit and failure messages, and "Try again".
- Language choice on the book page and in the player. Switching keeps the scene.
- Rs 100 per day for the whole app, on top of Rs 60 per story.
- Hand-written English and Bengali samples. The other 8 languages show as not available in the sample version.

Verified
- 92 tests pass; types and build are clean.
- At 375 px, played Hindi, English and Bengali in full: the same 8 pictures, every subtitle in its own language.
- From an empty database, three requests at once made one run each for Hindi, English and Bengali. The two
  translations made no image or LLM calls. Asking again for a finished language made no provider call.
- Killed every server process during a translation. "Try again" finished it, repeating only the interrupted unit.
- Tests cover a bad translation, the daily limit (also with parallel calls), and live mode refusing visitors.

Not done
- Real translation quality, and voices chosen by listening. Both need keys.
- A fluent Bengali reader should review the sample text.

## Phase 5: End screen - PARTIAL, real cards deferred
Done
- When a story ends: flashcards, then feedback, then "Read the book". A "Skip to" link opens it early. The teaser
  ends with "Play the full story" and the book links.
- Five flashcards per story. Each must cite known events, copy its quote word for word from the book and credit
  nobody, then pass a fact-check. Bad cards are dropped; fewer than 3 good ones means one more try, then no cards.
- Cards are translated with the Phase 4 checks. The book's own line stays, with "Our translation" under it.
- Feedback without an account: one editable entry per person per story, tied to a random ID in a cookie. The
  cookie is set only when someone sends feedback or opens a book link.
- Amazon, Flipkart and free-text links, built in code or stored after a person checks them. Clicks are counted.
- `/admin`: ratings, reading intent, clicks and recent comments by book and language.

Verified
- 127 tests pass; types and build are clean.
- At 375 px in Hindi, English and Bengali: let the story end, flipped a card, sent feedback, reloaded, edited it,
  and tapped every link. The admin page showed the same numbers. A failed save says so.
- In a production build the admin report returns 404 without the right token.
- On Flipkart, the Hindi search leads with Godaan. The free text opens in a new tab.
- An existing local database upgraded, and its three sample stories were remade with cards.

Not done
- Real card quality, which needs a key. A fluent Bengali reader should review the sample cards too.
- Nobody has looked at the Amazon results: the test browser could not open Amazon.
- No checked shop links are stored yet, so both shops open a search.

## Decisions
- 2026-12-25: No API keys until all phases are built (user). Everything runs on mocks.
- KV instead of R2, because R2 needs a subscription checkout.
- First book: Godaan, in Hindi.
- `@cloudflare/vite-plugin` stays on 1.x. Version 2 ignores wrangler.jsonc and needs the new `cf` CLI config.
- `@cloudflare/vitest-plugin` replaces vitest-pool-workers, which does not support Vitest 5.

- In live mode visitors can play finished languages, but only the admin can start a new one, until Phase 6 adds
  per-user limits and Turnstile (user approved).
- mayura:v1 runs in classic-colloquial mode, then formal. Modern-colloquial leaves English words in Latin letters.
- Pride and Prejudice is told in Sarvam's Indian English (en-IN).

- Flashcards run before narration and can never stop a story. Five cards of at most 500 characters keep a
  full-length translation under Rs 60.

## Open issues
- Feedback and clicks have no per-visitor limit until Phase 6, so counts could be inflated.
- Flipkart's Bengali search for Godaan shows other Premchand books. It may not sell a Bengali edition.
- Rs 100 a day covers about one new full-length novel plus one extra language. Raise `inrPerDay` if that is too slow.
- Number checks cover digits, not numbers written as words.
- If an original is remade, its translations keep the old words until they are rerun.
- After a hard server crash a run counts as dead only after 3 minutes, so "Try again" appears then.
- A call in progress during a crash is repeated, so it could be charged twice.
- Subtitle times are estimated from sentence length. Check them against the real voice.
- Script length is asked for in the prompt; only the maximum is enforced.
- Phase 0's chapter file had lost about a third of the text (fixed). Ingest now fails if text is lost.
- Phases that need real output or a deployment cannot fully pass their checks until keys are added.
- If the CPU test fails later, image and text steps move to the fallbacks in FINDINGS.md.
- The Sarvam credit balance is unknown. sarvam-105b introductory pricing ends on 31 Dec 2026.
