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

## Decisions
- 2026-12-25: No API keys until all phases are built (user). Everything runs on mocks.
- KV instead of R2, because R2 needs a subscription checkout.
- First book: Godaan, in Hindi.
- `@cloudflare/vite-plugin` stays on 1.x. Version 2 ignores wrangler.jsonc and needs the new `cf` CLI config.
- `@cloudflare/vitest-plugin` replaces vitest-pool-workers, which does not support Vitest 5.

## Open issues
- The rights check itself is Phase 3; Phase 1 only stores the evidence.
- Phases that need real output or a deployment cannot fully pass their checks until keys are added.
- If the CPU test fails later, image and text steps move to the fallbacks in FINDINGS.md.
- The Sarvam credit balance is unknown. sarvam-105b introductory pricing ends on 31 Dec 2026.
