# KITABE

Great novels, told in your language. Pick a novel and a language, and an animated likeness of its author tells you the
whole story, with illustrated scenes and subtitles. Then it sends you to the book.

Built for the Sarvam year-end hackathon with Sarvam's models and Cloudflare's free tier.

## Run it

You need Node 22.18 or later.

```sh
npm start
```

This installs everything, sets up a local database and opens the app at http://localhost:5173. It needs no keys or
accounts and costs nothing: it runs in **sample mode**, with hand-written samples from the first chapters of *Godaan*
(Hindi, English, Bengali) and *Nirmala* (Hindi), placeholder pictures and a tone in place of the voice.

To see a request from start to finish, search for "Nirmala", request it in Hindi and open "My requests". Requests need an
internet connection, because the book is really looked up on Wikidata and Wikisource.

```sh
npm test            # all tests, offline
npm run typecheck
npm run build
```

## Sarvam products used

KITABE integrates the following 11 Sarvam products and APIs. This table explains what each integration does and how
it contributes to the reading experience. The live status below records the project's latest documented deployment;
local sample mode uses fixtures and mock providers without making paid Sarvam calls.

| Product | What it does | Model or API used | How KITABE uses it | Integration status |
|---|---|---|---|---|
| **Sarvam Chat Completions** | Generates text and structured JSON from instructions and source material. | `sarvam-105b` through `/v2/chat/completions` | Extracts events and supporting quotes from chapters, builds the story outline, writes narrated scenes and teasers, and creates and checks flashcards. | Enabled in live mode. |
| **Mayura** | Translates text between languages. | `mayura:v1` through `/translate` | Translates an approved story and its flashcards into the reader's selected language. | Enabled in live mode. |
| **Bulbul** | Converts written text into spoken audio. | `bulbul:v4-flash` through `/text-to-speech/stream` | Narrates each scene using a preset voice and returns MP3 audio for playback. | Enabled in live mode. |
| **Saaras** | Transcribes speech and returns word timestamps. | `saaras:v4` through `/speech-to-text` | Listens to the generated narration and aligns subtitle timing with the words actually spoken. | Enabled in live mode. |
| **Document AI / Sarvam Vision** | Extracts text and reading order from scanned printed pages. | `/doc-ai/v1/job/parse` and job status/results APIs | Reads chapter scans when proofread typed text is unavailable, keeping story text in page order and removing headers, footers and other page furniture. | Enabled in live mode. |
| **Token Factory** | Provides access to a hosted language model for text analysis. | `deepseekv4.1-flash-1214` through `/v2/chat/completions` | Gives a second opinion by comparing a scene with relevant passages from the book and proposing possible contradictions for review. | Enabled in live mode. |
| **Prism** | Answers structured decision questions about supplied content. | `sarvam-prism` through `/v2/systemone` | Checks proposed contradictions against the evidence, drops unsupported findings, and checks scene tone before human review. | Enabled in live mode. |
| **Content Studio** | Dubs an audio recording into another language and exports audio and subtitles. | `/dubbing/jobs` and job start/status/export APIs | Creates dubbed versions of a 30-second book trailer using preset voices, with voice cloning disabled. A person reviews and publishes the trailer. | Published trailers are documented for *Godaan* in English and Bengali. |
| **Dictate** | Turns a spoken recording into written text. | `/v2/dictate` | Lets readers record feedback instead of typing it, then returns text for the feedback form. | Enabled in live mode. |
| **Managed Agents / Cowork** | Runs a configured agent with instructions and structured output. | Agent on `deepseekv4.1-flash-1017`, using conversation and response APIs | Divides a book's chapters across the reader's chosen number of days and proposes one discussion question per day. KITABE checks chapter coverage, order and question references. | One seven-day Hindi plan for *Godaan* is documented. New live plans remain disabled until a per-run cost is configured. |
| **Voice Agents / Samvaad** | Opens an interactive spoken conversation with a configured agent. | Voice Agents web-call runtime | Provides a reading companion that discusses the book using its approved knowledge base. Calls are limited to three minutes. | Integration is built; the live agent is not connected yet. |

### Where the integrations live

- [`src/worker/providers/sarvam.ts`](src/worker/providers/sarvam.ts): Chat Completions, Mayura, Bulbul, Saaras,
  Document AI, Token Factory, Prism, Content Studio and Dictate API adapters.
- [`src/worker/providers/planner.ts`](src/worker/providers/planner.ts) and
  [`scripts/planner-agent.ts`](scripts/planner-agent.ts): Managed Agents configuration and reading-plan requests.
- [`src/worker/providers/talker.ts`](src/worker/providers/talker.ts) and
  [`scripts/talk-agent.ts`](scripts/talk-agent.ts): Voice Agents call setup and reading-companion settings.
- [`src/worker/config.ts`](src/worker/config.ts): request limits and cost controls, including the gate on new live
  reading plans.

The two DeepSeek models run on Sarvam's platform and use the same credits; they are developed by DeepSeek. Scene
illustrations come from FLUX.2 klein on Cloudflare Workers AI, and the author's moving face is drawn by KITABE's own code.

## How it looks

The app is designed as a printed book: facing pages on a laptop, one page on a phone, Noto type for every script, and
paper, ink and bookcloth brown for colours. Pages turn between the main screens, and a reading lamp at the top switches between day and night.
All colours and sizes are set at the top of `src/app/index.css`. With reduced motion switched on, nothing turns or slides.

## How a story is made

```mermaid
flowchart TD
  R[Someone asks for a book or a language] --> B{Person?<br/>Turnstile}
  B --> F[Facts from Wikidata<br/>text from Wikisource]
  F --> C{Out of copyright in India?<br/>Text complete and proofread?}
  C -- no --> N[A clear reason]
  C -- yes --> E[Extract events, each with an exact quote<br/>sarvam-105b]
  E --> S[Choose the key moments, then<br/>write each from its passage<br/>sarvam-105b]
  S --> V[Compare each scene with the book, for the reviewer<br/>sarvam-prism and DeepSeek on Token Factory]
  S --> K{Every scene cites known events?<br/>Quotes in the book? Facts right?}
  K -- no, up to 3 tries --> S
  K -- yes --> I[Pictures<br/>FLUX.2 klein on Workers AI]
  I --> Q[Flashcards<br/>sarvam-105b]
  Q --> A[Narration<br/>bulbul:v4-flash]
  A --> H[Subtitle times, heard in the recording<br/>saaras:v4]
  A --> P[Story ready: My requests and phone notification]
  P -. another language .-> T[Translate script and cards<br/>mayura:v1]
  T -- same pictures --> A
```

## What runs where

```mermaid
flowchart LR
  App[React app<br/>player, library, requests] <--> W[Worker API<br/>Hono]
  W <--> D[(D1<br/>books, jobs, spending)]
  W <--> R2[(R2<br/>pictures, audio)]
  W --> WF[Workflow<br/>one step per unit of work]
  WF <--> D
  WF --> R2
  WF --> SV[Sarvam<br/>language models, translation, voice,<br/>listening, scanned pages]
  WF --> AI[Workers AI<br/>pictures]
  WF --> WS[Wikisource]
  W --> WD[Wikidata]
  WF --> PU[Push services]
```

- **Nothing is done twice.** Each unit of work and each provider answer is saved, so a story that stops carries on where
  it was. A run hands over to a new one before it reaches Cloudflare's limit on outside calls.
- **Nothing is overspent.** Every paid call is booked first against limits of ₹60 a story, ₹100 a day and ₹500 in all.
  When the free pictures for the day run out, the story waits for the next day.
- **Nothing is made up.** The language model sees only the book's own text. Events must carry quotes that are found in
  the book word for word, and each scene is written from the passage around one of them.
- **Nothing is recorded unread.** The model mixes up who did what, so a live story stops once its text is written. At
  `/review` a person compares each scene with the book, corrects it, or asks for a rewrite, and then approves it. Only
  then are the pictures and the voice made. Translations stop too.

## Content rules

- Only books first written in an Indian language or English, and out of copyright in India: 60 full years after the year
  the author died. The check runs when a book is added, on every read and before any spending.
- The narrator is always labelled "AI portrayal of" the author, and speaks with a stock voice. No voice is cloned.
- Flashcards offer one possible reading and credit no critic.
- Shop links are built in code or checked by a person. A model never writes a link.

Book texts come from Wikisource, and *Pride and Prejudice* from Project Gutenberg. Portraits come from Wikimedia
Commons. `catalog/books.ts` lists the source and the rights evidence for each.

## Real stories

Sample mode is the default. Live mode needs a Sarvam key and a free Cloudflare account, and only the `live` environment
in `wrangler.jsonc` turns it on. Without its keys the app refuses to start a story.

The prices of the language models in `src/worker/config.ts` are introductory and hold until 31 December 2026. After that
the app writes no new stories until someone enters the new prices and moves `LLM_PRICE_UNTIL`. Finished stories keep playing.

| Secret | For |
|---|---|
| `SARVAM_API_KEY` | Script, checks, translation, voice, subtitle times and scanned pages |
| `ADMIN_TOKEN` | Starting stories, approving texts and reading the report. Any long random text |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET` | The bot check. Without them visitors can only play finished stories |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Phone notifications. `npm run db:setup` makes a pair in `.dev.vars` for this computer; the live site has its own |
| `VAPID_SUBJECT` | The site's address, which push services ask for |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Signing in with Google. Without both, the live site offers no sign-in |
| `ADMIN_EMAILS` | Google addresses, separated by commas, that may open `/admin` and `/review` without the token |
| `SARVAM_PLANNER_ID` | The agent that writes reading plans, made once with `scripts/planner-agent.ts`. It also needs the highest cost of a run in `PRICES.agentRun` (`src/worker/config.ts`). Without both, the live site shows only plans already made |
| `SARVAM_TALK_AGENT` | The voice agent people can talk to about a book: `organisation/workspace/agent/version` from Sarvam's dashboard. `node scripts/talk-agent.ts` prints the settings to make it with |
| `SARVAM_TALK_KEY` | The key of Sarvam's Voice Agents, from Settings, API Key in its dashboard. Without it the app tries `SARVAM_API_KEY` |
| `SARVAM_TALK_BOOKS` | The books in that agent's knowledge base, by id, separated by commas. Other books don't offer a conversation |
| `SITE_URL` | The site's address, sent to Wikimedia so that it allows more lookups |

```sh
npm run generate -- godaan hi-IN         # shows the highest cost and starts nothing
npm run generate -- godaan hi-IN --yes   # writes the text, then waits for approval at /review
npm run generate -- godaan hi-IN --fresh --review   # tries the approval page on the sample story, for free
npm run trailer -- godaan en-IN          # the price of a dubbed trailer; --yes makes it, --publish makes it public
npm run narrator -- premchand            # draws the author from a public-domain portrait, for a person to approve
```

Set `APP_URL` and `ADMIN_TOKEN` to run these against the deployed site, https://ek-panna.ek-panna.workers.dev.

To update the site, apply any new migration with `npx wrangler d1 migrations apply ek-panna --remote`, then `npm run deploy`.

## Signing in

Signing in is optional: everyone can listen and ask for stories without it. An account shows a person's requests, news
and feedback on all their devices, and what they did as a guest moves into it. Sample mode has a pretend account.

People can use Google, or an email address and a password. The browser turns the password into a key with 600,000 rounds
of hashing, so the password itself never reaches the server. The app sends no email: a recovery code, shown once, sets a new
password. These accounts can never be admins, because nobody has checked who owns the address. On the live site they
appear once the Turnstile keys are set.

To turn on Google, make an OAuth client of the type "Web application" in the Google Cloud console with these redirect addresses:

- `https://ek-panna.ek-panna.workers.dev/api/auth/google/callback`
- `http://localhost:5173/api/auth/google/callback`

Locally, put the ID and secret in `.dev.vars` and restart. For the live site, apply the migrations, then set each one:

```sh
npx wrangler secret put GOOGLE_CLIENT_ID --name ek-panna
npx wrangler secret put GOOGLE_CLIENT_SECRET --name ek-panna
npx wrangler secret put ADMIN_EMAILS --name ek-panna
```

In the console, press "Publish app" so that anyone with a Google account can sign in.

## Find your way around

| Folder | What is in it |
|---|---|
| `src/app` | The React app |
| `src/worker` | The API and the Workflow. `pipeline/` makes stories, `providers/` holds the real and the sample services |
| `src/shared` | Types, languages and links used by both |
| `catalog` | The books, their rights evidence and their sources |
| `migrations` | The database |
| `test` | Tests |

`PHASES.md` is the build plan, `PROGRESS.md` says what is done and what is still open, and `DEMO.md` is the demo script.
