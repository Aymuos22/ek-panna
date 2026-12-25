# Progress

## Phase 0: Prove the risky parts - PARTIAL, live checks deferred
Done
- Current limits and prices read from the docs: `spikes/FINDINGS.md`.
- Scripts for Sarvam, images and Workflow CPU probes, run in mock mode only.
- Guard tests: mock default, spend cap, cache, chunking.
- Public-domain text and portrait for Godaan / Premchand: `spikes/input/SOURCES.md`.

Not done
- No real audio or images, no measured cost, no deployed 10 ms CPU test.

## Decisions
- 2026-12-25: No API keys until all phases are built (user). Everything runs on mocks.
- KV instead of R2, because R2 needs a subscription checkout.
- First book: Godaan, in Hindi.

## Open issues
- Phases that need real output or a deployment cannot fully pass their checks until keys are added.
- If the CPU test fails later, image and text steps move to the fallbacks in FINDINGS.md.
- The Sarvam credit balance is unknown. sarvam-105b introductory pricing ends on 31 Dec 2026.
