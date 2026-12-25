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

## Decisions
- 2026-12-25: No API keys until all phases are built (user). Everything runs on mocks.
- KV instead of R2, because R2 needs a subscription checkout.
- First book: Godaan, in Hindi.
- `@cloudflare/vite-plugin` stays on 1.x. Version 2 ignores wrangler.jsonc and needs the new `cf` CLI config.
- `@cloudflare/vitest-plugin` replaces vitest-pool-workers, which does not support Vitest 5.

## Open issues
- A call in progress during a crash is repeated, so it could be charged twice.
- Subtitle times are estimated from sentence length. Check them against the real voice.
- Script length is asked for in the prompt; only the maximum is enforced.
- Phase 0's chapter file had lost about a third of the text (fixed). Ingest now fails if text is lost.
- Phases that need real output or a deployment cannot fully pass their checks until keys are added.
- If the CPU test fails later, image and text steps move to the fallbacks in FINDINGS.md.
- The Sarvam credit balance is unknown. sarvam-105b introductory pricing ends on 31 Dec 2026.
