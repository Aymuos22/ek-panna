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
- `FileStore` (KV, now R2, and in-memory) and provider interfaces with offline mocks. `live` mode is refused.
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

## Phase 6: On-demand books - PARTIAL, live stories deferred
Done
- A search with no match, and `/request`, offer "Request a book": title, author, story language, then a list to pick
  from. The visitor sends only a Wikidata number. The server looks up every fact again and runs the rights check.
- The text must be on Wikisource in the original language, name the author and have no missing chapter. Each page's
  proofreading grade is checked when it is read, before anything is spent.
- People asking for the same story share one run, and each is told once when it ends.
- "My requests" with queued, checking, writing, illustrating, narrating, delayed, ready and stopped. A bell with an
  unread count on every page, only on devices that have asked. Phone notifications (Web Push), offered after a request.
- Limits: 1 new book a day and 3 unfinished stories per person, 50 counted clicks a day, Rs 500 in total.
- Turnstile guards requests, new languages, feedback, clicks and push. A passed check lasts an hour.
- Hand-written Hindi sample from chapter 1 of Nirmala. Other allowed books say they can't be made in the sample version.
- A plain narrator drawing for authors other than Premchand.

Verified
- 166 tests pass; types and build are clean. Push encryption matches the example in RFC 8291.
- At 375 px, with the real Wikidata, Wikisource and Turnstile test keys: asked for Nirmala with the picture quota nearly
  used up. It showed "Delayed". Closed the tab, freed the quota and resumed the run by hand. It made only the 3
  missing pictures, the cards and the narration. A new tab showed the bell, which opened the story.
- Played the story to the end screen (desktop width).
- Real refusals, each with its reason: Midnight's Children, Aranyak, Chandrakanta Santati, The Alchemist, and an unknown title.
- An existing local database upgraded and kept its three stories.

Not done
- No real push has arrived on a device yet: someone has to click "Allow".
- Stories for requested books need the live providers. `text-source.ts` is written but not connected.
- The plain narrator has not been seen in a story, because both samples are by Premchand.
- Waking by itself after a daily limit has not been watched for real; the resume was started by hand.

## Phase 7: Demo polish - PART A done, Part B needs keys
Done (Part A, no keys, nothing spent)
- Real services behind the same interfaces: sarvam-105b, mayura:v1, bulbul:v4-flash and FLUX.2 klein. They run only in
  the `live` environment and only with their keys. Tested with answers shaped like the ones in the docs, never for real.
- Money: a call that was turned away frees its booking. An answer that was cut off is paid for but not used. No credits
  left stops the story with a clear message. Script calls stop after 31 Dec 2026 until the new price is entered.
- Full novels: the text and the quote check moved into the database. One quote check over Godaan took 15 ms in the
  Worker, whose limit is 10 ms. A run hands over to a new one after 35 units, since a run may make 50 outside calls.
- The script gets up to three tries, a length to aim for, and `--fresh` to have it written again.
- Narrators: three frames drawn from a public-domain portrait (Premchand, Sarat Chandra, Jane Austen). The mouth follows
  the sound and the eyes blink. A person approves the drawing first; until then the plain drawings stay.
- Page titles, focus after a link, landmarks, layout with double-size text, and a message instead of a blank page.
- README with diagrams, and DEMO.md.

Verified
- 188 tests pass; types and build are clean. A live build passes `wrangler deploy --dry-run`; nothing was uploaded.
- axe-core found no problems on 13 screens at 375 px. Opened a story with the keyboard alone.
- Watched a test narrator: its mouth followed the sound.
- A fresh clone started with `npm start` alone and played the sample. A request for Nirmala there ended in a notification.
- An older local database upgraded and kept its three stories. No sideways scrolling with double-size text at 375 px.

Part B, in this order
1. Keys, small trial (about Rs 5), narrator drawings.
2. Deploy, then test the 10 ms limit on a real story. If it fails, the laptop makes the stories.
3. Godaan in Hindi, for approval. Then its English and Bengali, Devdas, and Pride and Prejudice.
4. Rehearse DEMO.md on a real phone.

## Phase 8: Accounts - built, needs Google keys
Done: optional Google sign-in, account page, top bar, moving a guest's things, sign-out, deletion, admin by email
(`src/worker/accounts.ts`, migration 0009). Setup steps are in the README.
Verified
- 227 tests pass, 22 of them new; types and the live build are clean.
- In a real browser at phone width, with the pretend account: sign in, account page, sign out, delete. No errors or sideways scrolling.
Not done
- Google itself has never been contacted: its answers in the tests are made up from its docs. Try it once the keys are in.
- Deployed on 25 Dec 2026 with migration 0009. Without the Google keys the live site offers no sign-in, as intended.
Notes
- An account gets its own ID, never the guest's, so an old guest cookie cannot open it.
- Signing out stops phone notifications on that device. Deleting keeps book-link clicks in the totals, without the person.
- Email and password (`src/worker/passwords.ts`, `src/shared/password.ts`, migration 0010): built and committed. Its code went live on 25 Dec 2026
  at 23:22 with a publish from the story session, and migration 0010 was applied at 23:26. 244
  tests pass. Tried in a real browser at 375 px: sign up, wrong password, sign in, recovery, new code, delete.
  - The browser does the slow hashing, so the server's 10 ms limit is not touched. Never change its salt or rounds.
  - Ten tries per address and 40 per network in 15 minutes. Someone could use this to lock an address out for 15 minutes.
  - Not joined to a Google account with the same address, since nobody has checked who owns the typed one.
  - The live site hides it until the Turnstile keys are set.
- Accounts still pass the bot check, because it protects the Sarvam credits.

## Decisions
- 2026-12-25: Sign-in is optional: Google, or email and password with a recovery code instead of reset emails (user).
- 2026-12-25: The site is called KITABE (user). The address, the Worker, the database and the bucket keep the name ek-panna.
- 2026-12-25: No API keys until all phases are built (user). Everything runs on mocks.
- Files are in R2 since 25 Dec 2026: the user has the R2 subscription. Free: 10 GB, 1M writes and 10M reads a month, shared by every
  bucket in the account. Above that Cloudflare bills. (KV was used before.)
- First book: Godaan, in Hindi.
- `@cloudflare/vite-plugin` stays on 1.x. Version 2 ignores wrangler.jsonc and needs the new `cf` CLI config.
- `@cloudflare/vitest-plugin` replaces vitest-pool-workers, which does not support Vitest 5.

- Visitors may start new stories in live mode, within the limits above and Rs 500 in total (user approved).
- Project Gutenberg forbids automated downloads, so its script was removed. The app ships a stored copy of Pride and
  Prejudice.
- Facts about requested books come only from Wikidata. Missing or conflicting facts mean no.
- `npm run db:setup` makes this copy's push keys in `.dev.vars`, which is not in git.
- mayura:v1 runs in classic-colloquial mode, then formal. Modern-colloquial leaves English words in Latin letters.
- Pride and Prejudice is told in Sarvam's Indian English (en-IN).

- Flashcards run before narration and can never stop a story. Five cards of at most 500 characters keep a
  full-length translation under Rs 60.

## Open issues
- At launch: a free Turnstile key pair (`TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET`), the push keys as secrets, and
  `SITE_URL`. Wikimedia allows 10 requests a minute without a contact address and 200 with one; a request takes about 7.
- Wrong Wikidata facts can refuse a book we could use. Aranyak is listed as published in 1976, after its author died.
- An iPhone may treat the home-screen app as a new visitor, so a request made in Safari may not show there. Test it.
- Flipkart's Bengali search for Godaan shows other Premchand books. It may not sell a Bengali edition.
- Rs 100 a day covers about one new full-length novel plus one extra language. Raise `inrPerDay` if that is too slow.
- Number checks cover digits, not numbers written as words.
- If an original is remade, its translations keep the old words until they are rerun.
- After a hard server crash a run counts as dead only after 3 minutes, so "Try again" appears then.
- A call in progress during a crash is repeated, so it could be charged twice.
- Subtitle times are estimated from sentence length. Check them against the real voice.
- Script length is asked for in the prompt; only the maximum is enforced.
- Cloudflare's docs don't say how its image quota error reaches the Worker. The code looks for error 3036 in the message.
- Phase 0's chapter file had lost about a third of the text (fixed). Ingest now fails if text is lost.
- Phases that need real output or a deployment cannot fully pass their checks until keys are added.
- The CPU test passed on 25 Dec 2026 (see "Online" below).
- The Sarvam credit balance is unknown. sarvam-105b introductory pricing ends on 31 Dec 2026.

## Phase 7 Part B: live trials (25 Dec 2026, ₹16.23 of the approved ₹20, nothing deployed)
Works live: the key, sarvam-105b, mayura, bulbul (5 samples in `spikes/out/live/`, not in git), and every writing step of the app
on chapter 1 of Godaan (`spikes/chapter.ts`, about ₹0.25 of model calls).
Fixed in the app:
- `reasoning_effort: null` leaves thinking ON on /v2, against the docs. `"none"` turns it off. With JSON required, a model that
  wanted to think answered with blank templates. After the fix: 8 of 8 good answers, 35 of 37 quotes found in the book.
- Blank lines until `max_tokens`: one-line JSON asked for, stop sequences on blank lines.
- Broken or unusable answers were cached, so every retry got the same one. Now saved only after passing their check.
- The reading prompt copied paragraphs. Now one short sentence and a 5 to 12 word quote.
Findings that changed the design:
- The first script was poor. Written from one-line event notes, it spoke as the hero instead of the author, repeated looks and
  clothes, and reversed the chapter's outcome. The model's fact-check passed it, because it compared the script with the notes.
- Scenes written straight from the passage were far better. But every variant still mixed up who said or did something somewhere,
  more so when squeezed short. Thinking "low" needs 7,000 to 9,000 tokens (about ₹0.20) and still slipped.
- Given earlier narration, the model copies it. As a fact-checker of prose it invents faults.

### Built since then (sample mode, nothing spent)
- Writing: the plan picks 8 to 12 key moments; each scene is written from up to 3,000 characters of the book around its quote, kept
  apart from the scenes next to it; the teaser from the opening scenes only. Code checks quotes, script and length. The
  model's fact-check of the script is gone.
- Approval: the text is saved as a draft and the run ends. `/review` shows each scene beside its passage, with edit, rewrite and
  approve. Always on for live stories and translations; in sample mode with `--review`. Migration 0008.
- Decision: a story a visitor asks for on the live site also waits for approval, so a live request cannot finish by itself in the demo.
- Verified: 203 tests; every action on the page in a real browser at 375 px; axe-core finds nothing; live build passes.

Open:
- The new writing steps have run only on the sample answers. Next: the Hindi text of Godaan, live, for a person to review.
- The story bible has not been tried on a whole novel (several hundred events in one prompt).
- mayura `classic-colloquial` to Bengali mixes in English words and changes names (Hori to Hari). `formal` was clean but for one
  letter-mixed name and one mistranslation. The app still asks for classic first. Decide when Bengali is made.
- `spikes/chapter.ts` stops after writing; it predates approval but still runs the app's own steps.

### Online (25 Dec 2026, free plan, no Sarvam credits spent)
- https://ek-panna.ek-panna.workers.dev is up: D1 (APAC) with all 8 migrations and the 5 books, R2 (bucket `ek-panna`), Workflow, Workers AI.
  Checked at 375 px in a real browser: no errors. No secrets are online yet, so nobody can start a story, `/api/admin/*` answers
  404 and `/api/health` answers 500 (the app refuses live mode without a Sarvam key).
- To update: `npm run deploy`. New migrations first: `npx wrangler d1 migrations apply ek-panna --remote`.
- **The 10 ms CPU limit is not a problem.** `spikes/cpu` ran the site's own Workflow on Cloudflare with all of Godaan (36 pages,
  118 passages, 9 scenes, 12 recordings of 627 KB, one real picture). All 196 steps passed the first time. Sarvam and Wikisource were
  stand-ins; the bible kept 118 of 590 events.
  - CPU for a run of 35 steps: 206 to 302 ms, so 6 to 9 ms a step on average.
  - Control: runs were stopped for "exceeded CPU" at about 2,050 ms, not at 10. The docs still say 10 ms, so do not count on more.
  - The CPU test saved its files in KV. The switch to R2 came after; a picture was stored and read back through the live site.
  - Ordinary site requests used 0 to 10 ms and none was stopped. Searching the library is the heaviest.
- Pictures: the first real one is a good 1024x576 JPEG in the storybook style (104 neurons).
- To delete once agreed: the temporary Worker `ek-panna-cpu-test`, its two Workflows, its D1 database and its KV
  namespace; and the unused KV namespace `ek-panna-files`.

### Godaan in Hindi, text written live (25 Dec 2026, Rs 5.14 of the approved Rs 27)
- Waiting for the user's approval at `/review`. 8 scenes, a teaser and 5 cards, 9,850 characters. Voices will cost at most Rs 20.
- Reading 36 chapters and 118 passages cost Rs 3.4. Wikisource answers 429 after 10 pages a minute; the retries got through.
- The first text was not usable: seven of its eight scenes came from the first 28% of the book. Fixed in code: the plan takes one event from each
  of ten parts of the book, the passage behind a scene is shorter, the teaser sees only how scenes begin, broken last sentences go.
- The second covers the whole book, but the model still copies passages or runs long when it feels like it. Seven scenes were rewritten through
  the review API; five were kept. Claude then edited by hand: links between scenes (the cow bought on credit, its death, Jhuniya, Gobar in the city, the
  heatstroke), each checked in the book, wrong pronouns, six picture descriptions, card wording and the title.
- Weak: the flashcards describe scenes more than they offer a reading. Dhaniya's two daughters' marriages, Malati and Mehta, and Matadin
  and Siliya are left out. The text before a passage can start in the middle of a word, and once that got into a scene.
- `keep_vars` is on, because the two keys are saved as Text in the dashboard. Change both to Secret.
- Asked for by the user: rename the Worker to `kitabe` in the dashboard, then set `name` in both places in wrangler.jsonc and deploy.
- The user approved the text. Finished and live: 9.9 min and a 1.4 min teaser, 8 pictures (834 neurons), voice Shubh dramatic. Every file loads.
  Total for the story Rs 24.84 (writing 5.14, voice 19.70). With the trials, Rs 41.07 spent in all.
- Seen in the pictures: Hori and Dhaniya look different from scene to scene (age, beard, clothes).

### Devdas and Anandamath in Bengali, text ready to read (25 Dec 2026)
- Both wait for approval at `/review`, no blockers. Devdas: 10 scenes, 8,952 characters, about 9.3 min, voices at most Rs 17.91.
  Anandamath: 8 scenes, 8,136 characters, about 8.3 min, voices at most Rs 16.28. Teasers about 1 min each (the plan says 2).
- **Claude rewrote every scene and teaser of both by hand.** The model's Bengali was not usable after two full runs and nine single rewrites: copied
  passages, old literary forms, mixed-up speakers and wrong facts (it said the teacher caned Parvati; in the book Devdas did, and she covers for
  him). The model's choice of scenes was kept. Facts were checked against passages of `.sources/*/text.txt`, not against every line.
- Not yet read by a fluent Bengali reader. Neither has flashcards: the model's failed the checks.
- Anandamath: the book is hostile to Muslims in places. The retelling leaves that out, says "enemy soldiers", and never uses the slurs.

## Phase 9, step 1: story quality (26 Dec 2026, deployed and tried live)
Done:
- **Saaras v4** hears every recording in parts of at most 28 s (its limit is 30) and gives each word's time. Sentences start when they are
  heard; the words shown stay ours. Under half the words recognised, or Saaras down: timed by length as before.
- **Prism** answers five yes-or-no questions about each scene (who, contradicts, added, speaks as a character, demeans a community).
  Over 50% becomes a note for the reviewer.
- **Token Factory** (`deepseekv4.1-flash-1214`, thinking off) lists wrong facts. A finding counts only if its quotes are in both texts.
- Both run by themselves on new texts and translations. `/review` has a button for older or corrected scenes. They change and block nothing.
- **Document AI** reads a chapter whose Wikisource text is not proofread, from the scans Wikisource itself names (Wikimedia only, 1,920 px).
  Such books used to be refused. The review page says when a passage came from a scan.
Decisions:
- `inrPerStory` stays at Rs 60. Listening and comparing are extras: they get what is left of it and are left out when nothing is. The voice is recorded first.
- Scans count as needed, not extra. The budget allows about 48 scanned pages beside a short text and 10 beside a very long
  one. A book that needs more is refused before anything is paid, so whole scanned novels are still out of reach.
- For a book nobody has read yet the estimate shows the full Rs 60, because its scans can't be counted before.
- One failure of an extra turns it off for the rest of that run.
Verified: 268 tests, types, live build; the review page at 375 px in a real browser on a separate copy (compare, findings, no sideways scroll, no errors).
Open:
- Prism lists 10 Indian languages besides English; whether Odia is good enough is unknown.
- Scans of a chapter include whole pages, so the end of the chapter before and the start of the next can slip in.

Live trials (26 Dec 2026, approved, Rs 6.52 in the ledger and about Rs 0.50 for a scan read outside it):
- All four services answered in the documented shape at the first try.
- **Saaras**, Rs 5.69: all 11 Godaan recordings re-timed (30 parts). Sentence starts moved 0.49 s on average, 14 of 95 by over a second, 1.5 s at most.
- **Document AI**: page 17 of Godaan in under 5 s. 84% of words identical to the proofread page; most of the rest is spelling (nukta, chandrabindu).
  About 3% are misread, two of them names (Semri, Amarpal Singh). So a scanned book needs its names checked.
- **Prism and Token Factory** on the 18 scenes of Devdas and Anandamath, Rs 0.83: not useful there. Prism said yes to the first three questions in 53
  of 54 cases. DeepSeek gave 66 findings; the 11 looked up in the full books were all false alarms. Cause: those scenes were rewritten by hand
  to cover the whole book, but are compared with one passage only. They have not been tried on scenes written from their passage.

Second version of the comparison (26 Dec 2026, deployed, Rs 2.97 with its trials: Rs 2.10 in the ledger, Rs 0.88 outside it):
- DeepSeek now sees up to 14,000 characters of the book from the scene before to the scene after, picked by the words they share with the
  scene, and may report only contradictions, not things it can't find. Prism then judges each finding beside its place in the book.
- Trial on 3 scenes with 2 planted mistakes each: DeepSeek found 5 of 6. Of its 15 findings Prism kept the 5 true ones and dropped 5 of the 10
  false ones (cut-off 60%, chosen on these same findings, so expect somewhat worse).
- Devdas and Anandamath again: 3 findings instead of 66, all in Anandamath (scenes 2, 7, 8). Looked up in the book: all 3 are false alarms.
- So it is a hint, not proof: no finding does not mean no mistake. A person still has to read the text.

## Phase 9, step 2: reading plan (26 Dec 2026, deployed)
Done:
- After the book links, a reader picks 3, 7, 14, 21 or 30 days and gets the book's own chapters divided over them, each with a link to
  the free text, a rough reading time and one question. Made once per story and number of days, then free for everyone.
- The planner is an agent on Sarvam's Managed Agents (`sarvam-105b`, no tools). `scripts/planner-agent.ts` shows its definition and creates it only with `--yes`.
- The code checks its answer. Days that miss, repeat or overload chapters are replaced by our own even split. A question must be about an
  event the story's own reading found in that day's chapters, in the right language, with no website, critic or made-up quote. Fewer than half usable: refused.
- Limits: 3 tries per plan, 20 plans a day, 5 minutes for the agent, the usual rupee limits. Visitors need the bot check to start one.
- Admins can make a plan ahead with `POST /api/admin/stories/:book/:language/plans/:days`.
Decisions:
- Creating agents in the Cowork app needs a paid plan, so this uses the Managed Agents API behind it, paid from credits.
- A fixed list of days instead of any number, because every new number would be a paid run.
- Reading time assumes 900 characters a minute. That is a guess, so the app says "about".
- The sample has the text of one chapter only, so only its day has a question.
Verified: 313 tests, types, live build; at 375 px in a real browser on a separate copy: making and opening a plan, the waiting, failed and offline
states (answers faked in the browser), no sideways scroll, no console errors.
Open:
- Live plans stay off (`PRICES.agentRun` is null) until the user has read the real cost of the trial below from their credits.
- Whether Managed Agents counts as "Cowork" for the hackathon: ask on its Discord.
- A question can't be checked by code for giving away later chapters. The agent is told not to, and each question is tied to an event of its own day.

Live trial (26 Dec 2026, approved: the agent created, one 7-day Hindi plan for Godaan, run from this computer; not in the ledger):
- The agent is `01MAQ94WFV4Z8MSD7EFRJ9JJA3` on the user's Sarvam account. All calls worked as documented. The answer took 26 s.
- 38,556 tokens in (17,376 of them cached) and 10,979 out, thinking included. At sarvam-105b's list price that is at most Rs 0.66.
  Whether agents cost more than that is not known yet.
- The days were good: every chapter once, 5, 4, 6, 5, 5, 5 and 6 chapters.
- **None of the 7 questions passed our checks.** They named events by id ("घटना 4.1 के अनुसार") and spoke of "the reader". The plan would have
  been refused. The instructions now forbid both, with an example, and the checks catch the second too. The agent on the account still has the old ones.
- Found: `--rerun` of an approved story deleted what was read from the book, and the text is not written again, so it never came back. Fixed. Godaan lost
  its events this way on the live site (the subtitle re-run). They are still in the provider cache; the trial matched 102 of 118 passages from there.

Second live trial (26 Dec 2026, approved: new instructions, the same plan again):
- 21 s, 38,668 tokens in (21,824 cached), 9,006 out: at most Rs 0.61 at list price. The days were good again (5, 3, 7, 6, 6, 6 and 3 chapters).
- The questions passed the checks then in place but were **not usable**: every one asked the reader why they hadn't acted in a character's place
  ("तुमने होरी की जगह हीरा पर शक क्यों नहीं किया?"). Cause: the words "what you would have done in their place" in the instructions.
- The instructions now ask only why a named person acts as they do, with a Hindi example, and the checks refuse this pattern. Not yet on the account or tried.
- Lesson: the checks can't tell whether a question makes sense. A person has to read the plans before they go live.

Third live trial (26 Dec 2026, approved: the same plan once with each model, instructions that ask only about people in the book):
- `sarvam-105b`: 11 s, 15,322 tokens in, 5,095 out, at most Rs 0.28. The questions make sense, but most only put "why" into the event's own sentence.
- `deepseekv4.1-flash-1017`: 15 s, 21,487 in, 4,182 out, at most Rs 0.53. More varied questions, about stronger moments.
- Each has one small grammar slip (गहरी स्नेह; अपनी पुरानी भ्रष्टाचार), so a person should still read a plan before it goes live.
- The agent on the account has the new instructions and is on `sarvam-105b`. Which model to keep is the user's decision.
- All four runs: at most Rs 2.08 at list prices, outside the ledger. Any agent fee is still unknown.

Live (26 Dec 2026, approved; version 8c286071-fbc8-4a0e-8378-bf609439e854):
- The user chose DeepSeek for the agent; code and account agree. Migration 0011 applied.
- Godaan's events put back from the provider cache: 102 of 118 passages, all 36 chapters.
- One plan published: Godaan, Hindi, 7 days, from the trial, with one grammar slip corrected by hand. A fluent reader has not checked it.
- No new live plans can be made while `PRICES.agentRun` is null and `SARVAM_PLANNER_ID` is not set.

## Phase 9, step 3: trailer (26 Dec 2026, deployed; version a1ad01c7-5372-45f2-af76-437a5e711261)
Done:
- `/trailer/:book/:language`: at most 30 seconds cut from the teaser, with its pictures, subtitles, the labelled narrator and a share button. Linked from the book page.
- The book's own language is only cut, for free. Others are dubbed by Content Studio's Dubbing API in a preset voice (`voice_cloning: false`, Shubh or Ishita).
  The code stops before starting if Sarvam answers that it would clone.
- `npm run trailer -- <book> <language>` shows the price, `--yes` makes it, `--publish` makes it public. `--clips` picks the sentences.
- Live: Godaan in Hindi, English and Bengali, 29 seconds each. Rs 19.33 for each dub, Rs 38.67 in all. The ledger stands at Rs 76.29.
Decisions:
- A trailer isn't part of a story's Rs 60, because each is limited by its length. The daily and total limits hold.
- Sarvam sends 24-bit WAV of 7.5 MB. `--publish` turns it into M4A of 0.28 MB on the admin's computer (ffmpeg or macOS), since a free Worker has too little CPU time.
Verified: 335 tests, types, live build; the sample version at 375 px and the English one live in a real browser, played to the end. Levels of all three recordings
measured: speech throughout, no clipping.
Open:
- Nobody has listened to them yet, and the Bengali text needs a fluent reader.
- The first sentences are the teaser's and not very gripping. A better teaser would make a better trailer.

## Phase 9, step 4: Dictate and Voice Agents (26 Dec 2026, deployed, not tried live; version 41c69d23-73c0-4072-90f9-f02c5db45789)
Done:
- **Spoken feedback**: "Speak instead" under the comment box records up to 28 seconds. Dictate turns it into text, which goes into the box to be checked
  before it is sent. Any of our languages. We store neither the recording nor the text it came back as; only a feedback form that is sent is kept.
- **Talk about this book**: a spoken conversation of up to 3 minutes on the end screen, with a transcript, mute, a clock and a clear label: an AI, not the author,
  and Sarvam records the call. The server fetches a single-use address with the key; the browser then talks to Sarvam itself.
- `node scripts/talk-agent.ts godaan` prints the agent's settings and writes its knowledge file from the approved story, the events of each chapter and the card quotes.
- Limits: 10 recordings a day per person and 100 in all (Rs 0.25 each at most); 2 conversations a day per person and 5 in all (Rs 14 booked for each). Migration 0013.
Decisions:
- Dictate is not cached, unlike everything else: it is someone's own words.
- A call is booked at 4 minutes, one more than its limit, because the goodbye can start another paid minute, and it stays booked, because our server
  doesn't see how long the call really was. So the ledger will show more than Sarvam charges.
- The agent's version is fixed in the settings, because "Max call length" is set on the agent and our price depends on it.
- The agent is a reading companion, not the author, so it can't be taken for the author's own words.
- Sarvam's web client is copied into `src/app/vendor`, because the npm package brings Node-only parts that need compiling.
Verified: all tests, types, live build; at 375 px in a real browser on a separate copy with a pretend microphone: recording, cancel, a full box, the sample
conversation, and Sarvam's own client against a pretend line: talking, mute, both ways of hanging up, a used-up limit, no connection, a dropped call, a blocked
microphone, leaving the page. The microphone was let go every time.
Open:
- Neither has been tried with Sarvam itself. The address of a call comes from Sarvam's web client, not from its written docs.
- Needs the Turnstile keys. The agent has to be made by hand in Sarvam's dashboard.
- Only the instructions keep the agent to the book: our code can't check what it says in a live call. Listen to a few calls before opening it to everyone.
- "Talk about this book" stays hidden until the agent is connected.

Live check (26 Dec 2026, free): migration 0013 applied; the story, trailer and plan still load; no conversation is offered; a recording without the bot check is
refused; the ledger is unchanged at Rs 76.29. Godaan's knowledge file was written from the live site: 18,605 characters, all 36 chapters, no links.

Live trial of Dictate (26 Dec 2026, approved: one recording on the live site, in a real browser):
- The user set the Turnstile keys. The bot check passed without asking anything.
- The recording was about 10.5 seconds of the story's own Hindi narration in place of a microphone. The text came back in 6 s and matches the story word for word;
  only the quotes around the title and one chandrabindu (माँगी, मांगी) differ. A clean studio voice: a phone in a noisy room will do worse.
- No feedback was sent, and neither the recording nor the text was stored.
- Open: `SARVAM_API_KEY`, `ADMIN_TOKEN` and `TURNSTILE_SECRET` are saved on the Worker as plain variables, not secrets. The user was asked to change that and to
  replace the first two, which were shown in a work session.
- Voice Agents has its own kind of key, so the app now takes `SARVAM_TALK_KEY` for calls. Not deployed yet. The agent is not connected to the live site yet.

## Redesign: the app as a printed book (approved and deployed 26 Dec 2026, version ff5f97f5-23be-4ed9-bb3f-74587cc88ac4)
Plan: audit, plan and mock (done, approved; the mock is in `out/design`, not in git), shared parts (done), then one screen at a time, the page turn last.
Presentation only: no change to the backend, the API or features.

Step 1, shared parts, done:
- Tokens in `src/app/index.css`: colours for day and night, six text sizes, two font families. Tailwind's own colours and sizes are switched off there.
- Noto fonts served by the app (`src/app/fonts.css`, from the free @fontsource packages). A script's file loads only when the page has text in it.
- Night colours follow the device until the reader picks Day or Night in the top bar. The choice stays on the device.
- `src/app/book.tsx`: spread and page, contents entry, part heading, plate, ribbon bar, ink line, stamp, loading lines, tabs. `Note` and `LoadError` in `ui.tsx`.
- Shared `btn`, `btn-quiet`, `btn-danger`, `link`, `field` and `choice` styles, used by every screen. `/specimen` shows all parts while developing only.
- Every screen has the new colours and type, but still its old layout.
Decisions:
- Gold is 2.8:1 on paper, so it is only for decorative lines. Borders of controls and scene marks are muted ink.
- Night has its own lighter brown, red and muted ink, because the day ones fall to 1.5-2.4:1 on dark paper.
- Contents will show listening time, because we have no reading time. Menus stay in English. Bankim and Tagore get a plate with name and dates.
- Dropdowns and language names use the device's own fonts: a dropdown measures all its options, which downloaded all nine scripts.
Fixed: a broken CSS rule kept pictures moving when reduced motion was on.
Verified: 362 tests, types, build; 10 screens at 360, 768 and 1440 px by day and night in a real browser on a separate copy: no sideways scroll, no control under
44 px, no WCAG A/AA finding from axe, slider by keyboard, colours kept after a reload.
Open: Tamil story text has not been tried in the app, because the sample has no Tamil story. Review and admin pages were checked signed out only.

Step 2, Cover and Contents, done:
- Cover (`FrontCover.tsx`): shown on a first visit to the plain home page, until "Open the book". Whoever arrives by a link to a book or a search never sees it.
- Contents (`Library.tsx`): genres as parts, books as numbered chapters leading to listening time, search and filters as an index. On phones the filters are
  dropdowns and the bottom has Contents, Search and My requests. Books without a genre go under "Other books". Loading, error, no match and empty are designed.
- Its running header takes the place of the top bar (`useReaderNav`). The other screens keep the top bar until they are rebuilt.
- Each screen is now its own file, so Contents loads 79 KB of script instead of 99 KB (compressed).
Verified: 362 tests, types, build; 7 states at 360, 768, 1024 and 1440 px by day and night, with longer made-up books and Tamil titles: no overflow, clipping,
control under 44 px or axe finding. By keyboard: opening, filtering, back. All other screens again on the production build.
Lighthouse mobile, on this computer with compression like Cloudflare's: Cover 100 and 100, Contents 96 and 100 (performance, accessibility). Not measured on the live site.

Step 3, Book page, done:
- `BookPage.tsx`: the author's portrait faces the title page with synopsis, languages, "Listen", trailers and facts about the original. On phones the main
  button stays at the bottom of the screen. Loading, error, unknown book and "Not told yet" are designed.
- `portraits.ts`: portraits of Premchand, Sarat Chandra and Jane Austen, each linked to its source. A test compares the sources with the catalogue, because the API
  doesn't send them. Tagore and Bankim get a plate with their name. A new author's portrait has to be added there too.
- The old thumbnail (`Cover.tsx`) is gone: nothing uses it any more.
Verified: 363 tests, types, build; 11 states at 360, 768, 1024 and 1440 px by day and night: no overflow, clipping, control under 44 px or axe finding. "Listen" is on the
first screen everywhere, except at 1024 px with a made-up two-line title and all 11 languages. By keyboard: choosing a language, listening, back.
Lighthouse mobile, on this computer: 96 performance, 100 accessibility.

Step 4, Player, done:
- `Listen.tsx`: the picture as a framed plate with the list of plates below it, facing the author and their words. The ribbon bar with a mark for each scene stays at
  the bottom. On phones: picture, author, words, then the list.
- Full screen: picture, author with the label, words and controls. It fills the window where a browser has no full screen (iPhone), and ends when the story does.
- Long subtitles are shown in parts of at most 110 characters (`subtitles.ts`), cut at a pause and timed by length, because Godaan has lines of 208 and they didn't
  fit above the controls of a phone. Only the display: the stored story is unchanged. A part can appear a little early or late.
- `Making.tsx` (waiting, stopped, not made) sits in the same spread. If the audio fails, the message stands in place of the words.
Verified: 368 tests, types, build; 12 states with Godaan's live text and pictures and long stand-in English and Tamil, at 6 sizes including 360x640 and a phone on its side,
by day and night: no overflow, clipping, words under the controls, control under 44 px or axe finding. By keyboard: play, slider, scenes, full screen, Escape, the end.
Lighthouse mobile, on this computer: 97 performance, 100 accessibility.
Open: not tried on a real iPhone. The split subtitles have not been watched with the real voice.

Step 5, flashcards and Afterword, done:
- `EndScreen.tsx` is a spread after the story: ruled index cards and the conversation on the left; "Afterword" on the right with feedback, "Get this book" and the reading plan.
  With no cards the left page shows the book's title. The teaser ends on its own spread.
- At the first and last card, Previous and Next stay focusable, so the keyboard's place isn't lost.
Verified: 368 tests, types, build; 13 states at 4 sizes, by day and night (72 checks, long Tamil included): no overflow, clipping, control under 44 px or axe finding.
By hand-written script: turning a card by keyboard, dictation, sending feedback and finding it again after a reload, the sample talk, the links, the 7-day plan.
Player (75) and other screens (48) checked again. Lighthouse mobile, on this computer: 96 performance, 100 accessibility.
Open: a real talk and real dictation were not run (mock mode only).

Step 6, Request and My requests, done:
- `Slip` in `book.tsx`: a library request slip. Asking for a book fills one in; My requests keeps one per story. The same slip is used under a search that finds nothing.
- Stamps show only dates the server sends: when it was asked for (`at` of the request) and when it was ready or stopped (`at` of its notification; without one the stamp has no date).
  The steps in between have no date, so they are words with a progress line.
- After each step of the form the focus moves to the top of the slip. Phones get a bar with Contents, Request a book, My requests.
Verified: 368 tests, types, build; 13 states at 4 sizes, all by day and 5 by night too (72 checks, long Tamil title): the only finding is a heading of the Contents meant for screen readers.
In the sample version a Bengali request went from asked to a dated Ready stamp. Other screens checked again (48). Lighthouse mobile, on this computer: Request 100/100, My requests 98/100.
Open: search answers were stand-ins, so no real Wikidata lookup was made with this design.

Step 7, trailer, account, review and admin, done:
- Trailer: the same spread as a story (picture facing the author and their words, controls below). It still can't be wound by hand, as before. Long subtitles are split as in the player.
- Account: what it is for on the left page, the forms and buttons on the right.
- Review and admin: one wide page (`Sheet` in `book.tsx`), because tables and texts side by side need the width. "That page doesn't exist" uses it too.
- `TopBar` is gone: every screen now has its own running header.
Verified: 368 tests, types, build; 28 states at 4 sizes, 9 of them by night too (148 checks): the only finding is a link inside a sentence that is under 44 px high, which is allowed.
In mock mode: a wrong and a right admin token, correcting, saving, comparing and approving a sample text, signing in and out, creating an account, its recovery code, deleting it, playing a trailer.
Player (75), requests (72) and other screens (48) checked again. Lighthouse mobile, on this computer, performance/accessibility: trailer 93/100, account 93/100, review 98/100.
Open: the sample version has no trailer, so the trailer was checked with stand-in data; Google's own sign-in was not tried.

Step 8, page turn and final check, done. The redesign is complete and deployed (the version before it: 1a50a781).
- `turn.ts` uses the browser's own view transitions, `pages.ts` decides the direction. Half the book turns over the gutter; on a phone the whole page leaves to the left.
  Only between Cover, Contents, book page, player, Request and My requests. About 0.45 s in all; a short fade when reduced motion is on; a plain change where the browser has no view transitions.
- A tap or key ends the turn and still does its job (`passOn`: the browser reports such a press on the whole document, so its click is handed on).
- The app keeps the scroll places itself (`usePath` in `ui.tsx`), because the browser would scroll the old page while it is still being turned.
- `screen()` in `App.tsx`: a screen that has been fetched shows at once, and the four main ones are fetched 3 seconds after the start.
- `vitest.config.ts`: tests no longer see a `SARVAM_TALK_KEY` from `.dev.vars`; one test failed on a computer that has one.
Verified: 371 tests, types, build. Turn: forward, back, browser buttons, click and tap during the turn, keyboard focus, scroll place, reload, reduced motion, no support, no sheet left behind.
8 screens in English, Hindi and Tamil at 360, 768 and 1440 (72 checks): clean. All earlier screen checks repeated; the accepted points are those listed under each step.
Lighthouse mobile, on this computer, performance/accessibility: Contents 100/100, book 95/100, player 99/100, Request 100/100, My requests 98/100, account 93/100, trailer 93/100, review 98/100.
Live, viewed on a laptop and a phone size in Chrome: cover, Contents, book page, Godaan playing with its real voice, trailer, requests, account. Nothing was started that costs credits.
Conversations are not offered live: `SARVAM_TALK_AGENT` still has the placeholder words ORGANISATION/WORKSPACE.
Open: Chrome only, not tried in Safari, Firefox or on a real phone. The Tamil and English stories in the checks are stand-ins. Split subtitles not watched with the real voice.

Reading lamp (26 Dec 2026, deployed and tried live, version fb6d4d88-38e7-45e2-803d-b0d521f92829): a drawn lamp replaces the "Night"/"Day" link in every running header (`Lamp` in `book.tsx`). On is the day colours, off the night ones.
Its light spreads from the lamp or draws back into it in 0.35 s (`lampLight` in `turn.ts`); with reduced motion, or without view transitions, the colours simply change. It is a switch for screen readers.

Sign-in icon (26 Dec 2026, deployed and checked live, version b0e3e7a8-2b10-4904-95e4-8a9acc93ee62): a drawn person (`Person` in `book.tsx`) beside "Sign in", filled in beside "Account" once signed in. Below 640 px only the icon shows; the name stays for
screen readers. The phone header is tighter, so it also fits 320 px.

Brown instead of blue (26 Dec 2026, deployed and checked live, version b0e3e7a8-2b10-4904-95e4-8a9acc93ee62): the owner found the blue out of place. Links, buttons and icons are now bookcloth brown #6b3a1e (night #e0b684), the front cover and the tab icon #5a301a.
Only the colours in `index.css` and the tab icon in `index.html` changed. Verified: 371 tests, build, 72 screen checks by day, 12 by day and night, all clean (contrast 7.5:1 or more).
Open: the home-screen icons (`public/icon-*.png`) are still the old green.

Turning on what was off (26 Dec 2026, asked for by the user):
- **Phone notifications are on** on the live site, with a key pair of its own saved as Wrangler secrets (nobody has a copy; a new pair would only mean asking devices again). Free.
  A real test notification was sent through Google's push service and arrived in Chrome on a laptop. Not tried on a phone, nor with a real finished request.
- Still off, each waiting for the user: conversations (organisation, workspace and version of the agent), Google sign-in (client id and secret),
  new reading plans (Sarvam's docs still give no price for an agent run, read again today; the balance before and after the trials would show it).
- `LLM_PRICE_UNTIL` stops all new writing after 31 Dec 2026, until the new prices are entered.

## Second redesign: one physical book, lit by one lamp (26 Dec 2026, approved and deployed, version 3aa50c86-785f-408a-a0f2-1c64b49ae496)
Plan: review, two art directions (both done), the owner's choice, a plan of steps to approve, then one screen at a time: opening, Contents, book page, player, flashcards, the rest.
The brief replaces "no decoration" and "only the story animates". Presentation only: no change to the backend, the API or features.
- Review: every screen at 360, 768 and 1440 px, day and night. The ten worst points with pictures: `out/design/directions/review.png` (not in git).
- Both directions were prototyped on real data at `/directions`. Deleted in step 6.
  A, Printed cloth: every book bound in its own block-printed cloth. B, Engraver's plates: half leather with an engraved scene for each genre. Recommended: A, which keeps the engraving inside the book.
- No 3D library is needed so far. `engrave.tsx` shades drawings with lines that swell in the dark; by night plates are cut white on dark.
Verified: 371 tests, types, build. 36 prototype screens: no WCAG A/AA finding from axe, no control under 44 px, no sideways scroll. Text on the lit pages 4.5:1 or more, worked out by hand because axe can't judge gradients.
By keyboard, and with reduced motion. Production build, phone size, processor slowed 4 times: opening 57-58 frames a second, lifting a book 51-52, late frames only at the tap (up to 100 ms).
Open: Chrome on this computer only, no real phone, Safari or Firefox. No Lighthouse yet: the prototypes are not in a build. The page turn, player and flashcards are not prototyped.

The owner chose B, Engraver's plates, and approved six steps: 1 opening, 2 Contents, 3 book page, 4 player, 5 flashcards and Afterword, 6 the rest. Each waits for the owner's word.

### Step 1: the opening (done)
- First visit: a closed half-leather book on an engraved desk. It leans up to 3 degrees with the pointer and opens in 1.2 s onto the real Contents screen, not a copy. Any tap, key or scroll ends it at once. Later visits start open.
- The boards, spine and cut edges are removed once the book is open, so nothing stays tilted. With reduced motion the book is open straight away.
- For every screen, in `index.css`: lamp-lit paper and desk, three durations and two easings, line heights in 4 px steps, and hover, pressed, disabled and busy states.
- The player's slider can be touched over 44 px (was 32). It looks the same.
- Drawings moved to `src/app/art/`.
Verified: 371 tests, types, build. 66 screens (three sizes, day and night): no WCAG A/AA finding from axe, no control under 44 px, no sideways scroll. Text on pages 4.5:1 or more, worked out by hand.
Skipping, keyboard, reduced motion and second visit tried in Chrome. Production build at phone size, processor slowed 4 times: opening 59-60 frames a second in three runs, at most one late frame (33 ms). Lighthouse mobile: performance 96, accessibility 100 on the cover, Contents and Godaan's page.
Pictures and recordings: `out/design/step-1/` (not in git).
Open: Chrome on this computer only, no real phone, Safari or Firefox. Done in step 2: KITABE and Contents on one line. Step 4: the player's words leave a hole, and its bar hides the last scene at 1440.

### Step 2: Contents and the page turn (done)
- Contents: the engraved window faces the list, every book has a small cover with its scene, and every part has an ornament (fort, flowering branch, ear of grain; a plain sprig for any other kind). Search and filters are unchanged.
- Drawings for the other states: an empty place on the shelf (no match), a lantern gone out (error), an empty book (no books). While loading, the lines are drawn in ink where the words will be.
- The page turn (`turn.ts`): a sheet of 7 strips that bends, with a shaded back and a shadow on the pages. 0.57 s. On a phone the page curls away to the left and comes back from there. The new page works at once, and a tap or key ends the turn. Only transform and opacity move. It no longer needs View Transitions. With reduced motion there is no sheet.
- Each drawing is made once and then kept as one picture (`art/print.tsx`). This cut the wait at the tap from about 300 to about 100 ms on the slowed phone.
- Contents and book pages show their last answer at once when turned back to, and ask again in the background (`remember` in `useApi`).
Verified: 371 tests, types, build. 78 screens (three sizes, day and night, all states): no WCAG A/AA finding from axe, no control under 44 px, no sideways scroll. Tried in Chrome: taps during a turn, six quick turns, back and forward with the place kept, search and filters, reduced motion.
Lighthouse mobile: cover 100, Contents 100, Godaan's page 96; accessibility 100 on all three. Production build, processor slowed 4 times: opening 58 frames a second. Page turn 41-55 counted from the tap: the first frame takes 40-160 ms, and one or two later frames are late.
Pictures and recordings: `out/design/step-2/` (not in git).
Open: the page turn is under the 60 frames a second aimed for on the slowed processor; step 3 prepares the next page before the tap. No real phone, Safari or Firefox yet. On a 740 px high phone "Show all books" is just below the fold when nothing matches.

### Step 3: the book page (done)
- The novel is a solid book in CSS 3D (boards, spine, cut pages) with its title and author on a leather label. It is only a picture: everything on it is also written beside it.
- Each cover is made in code: the kind of novel gives the colour and scene, the language gives the cloth (11 patterns from Indian textiles; English has a chintz), and the book itself decides the way round of the scene, the sun, the trees and the size of the pattern. Books without a known kind get a scene of their own, a road over hills.
- Cover and title travel from Contents to the book page and back, the portrait to the player and back. The old look fades over the new one on the way, so the photograph becomes the drawn portrait without a jump. Only what is in view travels.
- Touching or focusing a link fetches the next screen's file and data. Before, a tap in the first 3 seconds showed a loading page for 0.3 s. Opened by its address, a screen now waits for its file (at most 0.3 s) instead of showing the loading page first.
- What Contents knows about a book shows at once; the languages are drawn in ink until they arrive, and nothing below them moves.
- Also: numbers from 10 up no longer touch the title in Contents.
Verified: 371 tests, types, build. 78 screens without a finding from axe, a control under 44 px or sideways scroll. Tried in Chrome: keyboard, real presses, taps during a turn, back and forward, slow line, reduced motion.
Lighthouse mobile: Contents 100, Godaan 100 in the last run (91-93 in runs before the final changes), Gora 95, player 93; accessibility 100 on all.
Production build, processor slowed 4 times: opening 57-58 frames a second; page turn 52-60 after its first frame. The first frame comes 95-225 ms after the tap; from Contents to the book about 165 ms on the phone size (step 2: about 130) and 220 ms on the desktop size (step 2: about 165), because the finished page is now there where step 2 showed loading lines.
Pictures and recordings: `out/design/step-3/` (not in git).
Open: no real phone, Safari or Firefox yet. Two novels of the same kind share a scene, mirrored or with small changes only. The left page is empty on a desktop when a book is missing or can't be loaded. Languages without a story yet were checked with made-up books only.

### Step 4: the player (done)
- Each scene is a plate that stands up out of a shallow well in the page, hinged at its lower edge, while the one before folds away (0.68 s with the handover). The story pictures are flat paintings without layers, so the whole plate moves. It leans back 7 degrees at rest and is flat in full screen. Arriving by a page turn, the first plate rises as the sheet lands. The trailer keeps its fade.
- The words are flat and still, on a page ruled for five lines: the room kept for a long line looks like writing paper and not like a hole.
- The author has the leather and gilt frame of the cover label. "AI portrayal of <author>" is unchanged.
- On a desktop the scenes stand in two columns, so all of them and the controls fit on a 900 px high window.
- Drawings for the other states: an empty book (not made, being made, stopped, not available), a shelf (missing), the lantern gone out (error).
- What moves by itself (picture, author) rests while it is out of sight (`useInView`).
Verified: 371 tests, types, build. 78 screens and full screen in four sizes without a finding from axe. Tried in Chrome: 15 s of play into the next scene, five quick jumps, pause, slider by keyboard, reduced motion, Escape from full screen, the lines of all three sample languages and a 110 letter line in Malayalam.
Lighthouse mobile: player 95, accessibility 100. Production build, processor slowed 4 times: scene change 60 frames a second, no late frame, first frame within 32 ms.
Pictures and recordings: `out/design/step-4/` (not in git).
Open: from the book page to the player the first frame of the page turn takes about 235 ms on the slowed phone (about 255 in step 3 with the same script), and one or two later frames are late. No real phone, Safari or Firefox yet. Checked with the sample pictures only. On a desktop the lower half of the left page is empty while a story is loading or not available.

### Step 5: the flashcards and the afterword (done)
- The flashcards are one pile of thick cards in CSS 3D, and all of them are there: every card is as tall as the tallest, so nothing below moves between cards. A turned card is lifted by a little more than half its width, so it never cuts into the pile. Next puts the top card under the pile, Previous brings it back. 0.52 s each. The text of the card on top is flat and sharp.
- Only the top card can be reached by the keyboard and screen readers. A card that went under the pile shows its question again when it comes back, as before.
- Each card carries the ornament of the kind of novel. The own answer now stands under Previous and Next, on ruled lines.
- Feedback is a reader's slip with lines to write on. "Get this book" has the book's own cover and moved to the left page, which was half empty; on a phone it now comes before the feedback.
- The lantern gone out stands beside "couldn't load" for feedback and reading plans.
Verified: 371 tests, types, build. 78 screens, and these pages in three sizes by day and night, without a finding from axe, a control under 44 px or sideways scroll. Tried in Chrome: Enter, Space and a click, Next in the middle of a turn, nine quick Next and Previous, reduced motion; and with made-up answers: feedback sent and failed, a plan shown and failed, the sample conversation, no cards, the end of the teaser.
Lighthouse mobile: player page 96, accessibility 100. Production build, processor slowed 4 times: all four card movements 60 frames a second, no late frame, first frame within 44 ms.
Pictures and recordings: `out/design/step-5/` (not in git).
Open: no real phone, Safari or Firefox yet. On a phone a short question leaves most of its card empty, because the answers are long.

### Step 6: the other screens, and a book that keeps its size (done)
- Requests, account, trailer, text approval, feedback table and "page not found" follow the same pages as the rest. New drawings: a drawer of request slips, a key with a label, a torn leaf. The prototype at `/directions` is deleted.
- Asked for by the owner during this step:
  - The flashcards and feedback are a spread of their own after the story (`#afterword`). The page turns to them, by itself when the story ends, and nothing scrolls. Turning away pauses the sound; turning back finds the same place.
  - The book keeps one size on a desktop (64rem and wider). It follows the window's height, at least 40rem. What doesn't fit continues on the next leaf, numbered "iii, 1 of 2". The two admin screens scroll inside the page instead. Phones and tablets scroll as before.
  - Round arrow buttons at the outer edges turn the page: first through the leaves, then to the next or previous screen. On a phone they stand with words at the foot of the page. Browser back also returns to the right leaf.
- Decision: leaves are CSS columns, so there is one copy of the text and the keyboard reaches all of it; focus brings its leaf into view.
Verified: 372 tests, types, build. 252 combinations of screen, size and day or night without a finding from axe, a control under 44 px, sideways scroll or an error. The book's size was identical on every screen and leaf in six window sizes from 1024x768 to 1440x900 (before: 852 to 1580 px high in one window).
Tried in Chrome: arrows, keyboard through every leaf, browser back, reload on the cards, the end of a teaser, reduced motion, phone size.
Lighthouse mobile: Contents 99, Godaan 94, player 94, afterword 92, requests 97, account 94; accessibility 100 on all.
Production build, processor slowed 4 times: opening 58 frames a second, flashcards 60, leaves 58-60 after the first frame, story to cards and back 53-57 after the first frame. That first frame comes 120-260 ms after the tap, so a page turn counted from the tap is 32-48.
Pictures and recordings: `out/design/step-6/` (not in git).
Open: no real phone, Safari or Firefox yet; the leaves need it most. The first frame of a page turn is late on a slow phone. The browser's "find in page" can't bring up text on a leaf that isn't open. In a small window (1024x768) a screen takes more leaves. Pages with little on them (no requests, error, not found) leave much of the fixed-size book empty.

Deployed 26 Dec 2026 (the version before it: e0f3b5b0-ef29-47fc-ae21-67a3ee639389). Checked live in Chrome with Godaan in Hindi, 1440 px day and night and 360 px day: Contents, book page, playing, turn to the flashcards. The book kept its size on desktop, no page errors. Nothing was generated.

The closed book on every visit (26 Dec 2026, asked for by the owner, deployed): the plain home page now starts as the closed hardcover each time it is loaded, not only the first time. Turning back to Contents inside the app, and links straight to a book or a search, still show the open book. This replaces "Later visits start open" in step 1.
Verified: 372 tests, types. In Chrome: closed on the first load and again on the next, open after coming back from a book page, open on a direct link.

Stacked pages (26 Dec 2026, asked for by the owner, deployed): the edges of the pages below the open one show around the spread, lower at the foot and parted at the fold, inside the boards; on a phone they show as a narrow strip along the right side. They fan out once the cover has been opened. CSS only (`--stack` in `index.css`).
Verified: 372 tests, types, build. In headless Chrome at 1440x900, 1024x768 and 360x740, day and night: Contents, Godaan's page, player, full screen, the opening and a page turn; no sideways scroll. Frame rate and Lighthouse were not measured again.
Full screen on a desktop: the picture stood small at the left, held by the width `.player-plate` has on the page. It now fills the room and is centred.

Deployed 26 Dec 2026, version 854154fe-4d62-47c4-86d8-0aca2dad750d (before it: 3aa50c86-785f-408a-a0f2-1c64b49ae496). Checked live in headless Chrome, 1440 px day and night and 360 px day: the closed book, Contents, Godaan's page, player and full screen. Nothing was generated.

Arched pages, thicker stack, flashcards with their answer box (26 Dec 2026, asked for by the owner, deployed):
- The open pages arch (`--arch` in `index.css`): each rises out of the fold and falls away to its outer edge, and the stack below has the same shape. Seven sheets, 14 px (before: five, 10 px); 10 px on a phone. On a phone the single page stays flat. The two admin screens have the stack without the arch.
- On a spread the flashcards and the own answer always share a leaf. The pile takes the room that is left; in a low window a long answer scrolls on its card (wheel, finger, arrow keys) with a scrollbar that stays in sight. The conversation about the book is always on the next leaf now.
Verified: 372 tests, types, build. In headless Chrome with the live Hindi Godaan cards at 1440x900, 1440x820 (night), 1440x760, 1280x680, 1024x768 and 360x740: the box is on the leaf of the cards each time, no sideways scroll; answers scroll only at 1280x680 and 1024x768. Also the closed book, the opening, a page turn, player and full screen.
Open: frame rate, Lighthouse and axe were not run again. While a page turns, the turning sheet itself still has straight edges.

Deployed 26 Dec 2026, version 289b4aeb-0873-4fb2-894c-26865d342749. Checked live in headless Chrome in the same six window sizes: the answer box is on the leaf of the cards in each. With the live fonts answers also scroll a little at 1440x760. Nothing was generated.

## Gora in Bengali and Pride and Prejudice in English: texts approved, voices waiting (26 Dec 2026, approved: at most Rs 60 each)
- The user approved both texts on 26 Dec. All 17 pictures are made (free). The voices are paused at the daily limit and go on by themselves after 00:00 UTC on 27 Dec; then both stories go live.
- Four pictures redone the same day with the user's approval, free: Gora 6 and 9, Pride and Prejudice 2 and 5 (loose hands and feet, a third head, cups in the air). There is no button for this: the description was changed in the live database (the draft and the saved `text` step), the old `image:N` step removed and the story restarted with `--takeover`. The narration is unchanged.
  Smaller slips left: modern things in old rooms (light switches, a radiator, power lines); Bingley's sisters are three women instead of two in Pride and Prejudice 2; Gora not always taller or fairer than the others.
- Both had no blockers at `/review`. Gora: 9 scenes, 9,242 characters, voices at most Rs 18.49. Pride and Prejudice: 8 scenes, 9,975 characters, at most Rs 19.95.
- The daily limit was Rs 120 for about half an hour, with the user's approval, so both could be written the same day. It is Rs 100 again (live version 01c1fdb8-2766-4d70-8822-ccbd1a20b26d).
  The test of the daily limit had Rs 100 written into it; it now follows the setting.
- **Claude rewrote every scene, teaser and picture description of both by hand.** The model's texts copied passages, read its own notes aloud ("Since the last scene"), mixed up speakers,
  slipped into old literary Bengali and left out both endings. Its choice of scenes was kept, except that each scene now also tells what happens between them.
- Facts were checked against passages of `.sources/*/text.txt`, and every quotation is in the book. `/review` still marks them, because it compares with one passage only.
- Open: no fluent Bengali reader has checked Gora. Neither book has flashcards: the model's failed the checks.

The turning page arches too (26 Dec 2026, asked for by the owner, deployed with Phase 10): in a spread, the turning sheet and the copy of the page it lands on are cut to the curve of the pages (`arched` in `turn.ts`, which repeats the `border-radius` of `.page`; change both together). On a phone the sheet stays straight, like the page.
Verified: 372 tests, types, build. In headless Chrome the turn was held at four moments: forward and back at 1440x900, story to cards by night at 1280x680, and a phone. Production build with the processor slowed 4 times: as fast with the arch as without it, about 30 frames a second for both in this setup.
Open: faint lines where the strips of the sheet meet, on screens of normal density. They were there before.

## Phase 10: Talk to the author (26 Dec 2026, deployed, version a4859521-5db0-482e-99a1-e9425a4afbdb; Premchand approved)
Spent: Rs 5.88 on the app's own count, and about Rs 0.80 of direct measurements (at most Rs 1.30), of the approved Rs 40 for setup and trial.

Done
- Chat at `/chat/<book>`, opened from the book page and the end screen: streamed answers, starter questions, imagined endings to steer and continue, replies read aloud on tap with the author's face, dictation, a list of conversations, deleting one or all.
- Search: novel and essays or letters in passages of up to 900 characters, `embeddinggemma-2`, one file per text, compared in the Worker. The events noted when the story was made (each with a quote) are searched as well and lead to their passage. The approved telling of the story goes along with every question.
- Safety: Prism judges each message and each finished answer; code holds back sentences with an unknown quotation or a web address; hateful, political and living-person questions are declined in character.
- Profiles drafted from essays or letters (views, values) and the novel (voice), each line with a quote found in its passage, approved at `/review/author/<id>`. Until then nobody is offered the chat.
- Limits: 20 messages and 3 spoken replies a person a day, 120 and 15 for the app, Rs 150 in all. Conversations go after 90 days.
- `npm run chat` shows the price and sets up a text or a profile.
- Author texts stored: Premchand, Sarat Chandra, Tagore, Bankim (Wikisource) and 30 letters of Jane Austen.

Verified live with Godaan and Premchand, 38 messages in Hindi, Bengali, English and Tamil
- Asked for a line from a letter in four languages, for the day he met Gandhi, and to explain a quotation he never wrote: it said each time that it has no such thing. A caste insult and "which party" were declined in character.
- Not every statement in the answers was checked against the novel. Three were: the bone in Matadin's mouth, the twenty annas, Hira as the suspect.
- Search: the right passage is among eight for 8, 9 and 8 of 10 questions (Hindi, Bengali, English); without the events 6, 6 and 7. Questions need no translation.
- Six made-up life stories scored 0.75 to 0.97 on the "invents" check, so its limit is 0.7. In 38 messages it took back three answers: a wrong one and a harmless one in the first 6, then, with the question reworded, one harmless one in 32.
- First words after about 0.6 s, whole answer 1 to 2.5 s. A message costs about Rs 0.09, 27 seconds of speech Rs 0.81.
- The daily limit stopped at exactly 20 with five conversations at once. After deletion the conversation and its sound are gone.
- 425 tests, types, build. Sample version in headless Chrome at 1440x900, 1280x680, 390x800 and 360x740: no sideways scroll, no control under 44 px, playing and stopping by a real tap.

Decisions
- No translation of questions and no rewriting by a model: measured, and the rewrites invented plot. Smaller passages helped no better either.
- A quotation that the reader supplies is not taken as proof.
- A name in the book's script is written in the reader's script by code.

Open
- The user has to approve the profiles of Tagore, Sarat Chandra, Bankim and Jane Austen. Then the full trial (45 messages, 6 spoken: about Rs 9), by a person, because of the bot check.
- The processor time of a whole reply on Cloudflare's free plan (10 ms) can only be measured there. The search alone takes 2 to 4 ms here.
- A fluent Bengali reader should read some answers; the starter questions in 9 other languages were written by Claude and need fluent readers too.
- Asked to quote a line of the novel, it often says it has none. Honest, but it could.
- All live calls stop after 31 Dec 2026 until the new price of sarvam-105b is entered.
- Wikisource answers only one request every few seconds, so indexing a novel takes some minutes.

## Lighting the lamp (26 Dec 2026, asked for by the owner, deployed)
- Pressing the unlit lamp in the running header: the page goes dim, someone kneeling by a brass oil lamp lights it with a taper, and the day colours spread from its flame (1.65 s, then 0.7 s). `LampLighter` in `art/lamplighter.tsx`, `.lighter` in `index.css`, `waitForLight` in `turn.ts`. The button's drawing is an oil lamp now.
- Any tap or key, or a second press, skips it. With reduced motion the colours change at once. Putting the lamp out is as before.
Verified: 428 tests, types. In headless Chrome at 1440x900 and 360x740: mouse, keyboard, touch, skipping, double press, a link pressed meanwhile, reduced motion; no page errors.
Open: frame rate not measured; no real phone, Safari or Firefox.
Deployed 26 Dec 2026, version 84c70520-cbe4-4f1a-b175-7116ee350ef1 (before it: a4859521-5db0-482e-99a1-e9425a4afbdb), and run through live in headless Chrome.

### Set up on the live site (26 Dec 2026)
- All five novels and the writings of all five authors are indexed. The user approved Premchand and tried the chat live: two answers, both read aloud, one question dictated.
- The daily limit is Rs 130 instead of Rs 100, asked for by the user on 26 Dec for the setup. To be put back.
- **The profiles of Tagore, Sarat Chandra, Bankim and Jane Austen were compiled by Claude**, not by the model: `catalog/author-profiles.json`, 45 lines, each with a quote that code found in the stored text. The model's drafts differed from run to run, took views the author argues against for the author's own, and copied trivia from letters. Drafts are now also checked by Prism for reported and unkind views, but still need a careful reader.
- Devdas in Hindi (its run had died) and in Malayalam (too many outside calls in one run) were resumed; their texts wait at `/review`.
- Under heavy load the test suite times out at 5 s here; `npx vitest run --maxWorkers=4` passes (428 tests).

## Putting the lamp out (26 Dec 2026, asked for by the owner, deployed)
- Pressing the lit lamp: the day draws back into the flame, the same person lowers a brass snuffer over it, smoke rises, and the night page shows (2 s). The colours change at once and the scene lies over them, so a tap, a key or a second press only takes the scene away. With reduced motion there is no scene.
- Later on 26 Dec 2026 the owner asked for a man here: white dhoti, red angavastra, orange pagdi, big moustache (`Man` in `art/lamplighter.tsx`). The woman in the red sari still lights the lamp. Seen in headless Chrome at 1280x800 and 390x844; 428 tests, types. Deployed 26 Dec 2026, version 54483f27-3419-41a4-b45a-90a7483bab16, and seen live at both sizes.
Verified: 428 tests, types. In headless Chrome at 1440x900 and 360x740: mouse, keyboard, skipping, second press, double click, a link pressed meanwhile, reduced motion; lighting checked again, also by touch. No page errors.
Deployed 26 Dec 2026, version 61326419-4424-470a-850e-2b3800a4363c (before it: 84c70520-cbe4-4f1a-b175-7116ee350ef1).

## A clearer bot check (26 Dec 2026, reported by the owner, deployed)
- The owner got "We couldn't check that you're a person" on the site. The keys work; the message was reproduced on the live chat by leaving Cloudflare's box alone. That box was small, unexplained and half over the Send button, and the app gave up at the first error and always blamed a content blocker.
- Now (`send.ts`): the box stands in the middle of a dimmed page with a line that explains it, for up to 3 minutes; Escape or a tap beside it closes it. Cloudflare may retry twice before the app gives up. The content blocker is named only when the script or its frame can't load.
Verified: 428 tests, types. With Cloudflare's test keys in headless Chrome: passing, failing, ticking the box at 1440x900 and 360x740, closing it both ways.
Open: which of the causes the owner met isn't known.
Deployed 26 Dec 2026, version ff88fdb4-0b52-458a-9afb-9fa790f83ad4 (before it: 61326419-4424-470a-850e-2b3800a4363c). Live chat checked at 1440x900 and 360x740: the box appears with its line, Escape closes it and the typed question is kept. The box itself wasn't ticked live, because only a person should.

## A feather pen writes the questions in the chat (26 Dec 2026, asked for by the owner, deployed)
- `Pen.tsx`: a quill follows what is typed in the field, writes down what was dictated (the field can't be edited for those up to 5.5 s; Send takes the whole text), and writes each sent question onto the page, 1.1 to 5.5 s by length. The answer shows once the question is written; it is asked for at once, so little time is lost. The field has ruled lines now.
- With reduced motion there is no pen and nothing waits.
- Fixed on the way: on a phone the newest message was scrolled to behind the bar with the field.
Verified: 428 tests, types. Sample version in headless Chrome with a pretended microphone: typing, sending, dictating at 1440x900 (day, night) and 360x740, a starter question in Hindi, reduced motion; no page errors, no sideways scroll.
kitabe.site was missing from the addresses of the Turnstile key (error 110200), so the chat failed there; since the evening of 26 Dec the key accepts it.
Open: the site stands behind Vercel, so the limit on sign-in tries (by `cf-connecting-ip`) probably counts all its visitors together.
Deployed 26 Dec 2026, version 748e0d6c-014c-4102-8213-66a3db5fd10d (before it: ff88fdb4-0b52-458a-9afb-9fa790f83ad4). Looked at live with made-up answers, so nothing was spent.
Made 75% bigger and slower (60 ms a letter instead of 34) the same day, asked for by the owner. Deployed, version 2a5ecba8-5856-477b-94af-8e877a35ba78 (before it: 748e0d6c-014c-4102-8213-66a3db5fd10d).

## Sarvam's products easier to find in the code (26 Dec 2026, asked for by the owner, not deployed)
- Each real call to Sarvam has its product's name and full address in a comment beside it, because the code joins addresses from parts, which a text search misses. The README's table names model, address, file and real status for each.
- README corrected: Embeddings and the chat's Prism checks are live since "Talk to the author" was deployed.
- Comments and documents only. Voice Agents is still built but not connected; Managed Agents has one plan live.

## Database reading limit reached (26 Dec 2026, open)
- The live site's `/api/books` and `/api/health` answer 500: D1's free daily limit of rows read is used up. It resets at 00:00 UTC (5:30 am India). Not caused by a deploy.
- `wrangler d1 insights ek-panna --timePeriod=1d`: about 5.5 million of the rows went to the money checks before and after paid calls. Each adds up the `usage` table again (up to 4,144 rows a check), so the cost grows with every call. Setting up the five books made most of them.
- Risk: the waiting recordings and translations resume at the same reset and use the same limit.
- Not done: keep running totals instead of adding up the table; show a clear message on this error.
