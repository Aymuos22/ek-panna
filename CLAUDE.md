# Project: author-narrated animated novel stories (Sarvam year-end hackathon)

Users pick a novel and a language. An animated likeness of its author explains
the whole story, with illustrated scenes. Goal: get people reading more books in
Indian languages. Build plan: PHASES.md.

## How to work
- One phase at a time. Plan first, wait for my approval, then build.
- A phase is done only when its checks pass. Show me how you verified them.
- Then update PROGRESS.md (done, decisions, open issues), commit and stop.
- Keep the app runnable. No features from later phases.
- Do not guess APIs, limits or prices. Read https://docs.sarvam.ai/llms.txt and
  current Cloudflare docs.
- Ask only questions that block you; otherwise state the assumption.

## Money: only Sarvam credits
- Everything else must run on free tiers. Never enable a paid plan or paid API.
- If something cannot be done free, stop and propose an alternative.
- Show estimated Sarvam cost before any generation run. Cache every result.
- Mock mode is the default in development and tests and spends nothing.
- On an exhausted quota, pause the job and resume after reset.

## Stack
- Sarvam first: sarvam-105b (LLM), bulbul:v4-flash (TTS), mayura:v1
  (translation), Sarvam Vision (OCR, scanned books only).
- Cloudflare for the rest: Workers (TypeScript, Hono), React + Vite + Tailwind
  on static assets, D1, KV, R2, Queues, Workflows, Turnstile.
- Images: Workers AI @cf/black-forest-labs/flux-2-klein-4b (max 4 reference
  images, each under 512x512).
- Put providers and storage behind interfaces.
- Free-tier limits to verify: 10,000 Neurons/day; 100,000 requests/day; 10 ms
  CPU and 50 subrequests per request.

## Content rules (enforce in code)
- Only books originally written in Indian languages or English.
- Only public-domain works (India: 60 years after the calendar year of the
  author's death), using original text or a public-domain translation.
- Ground every summary in the ingested text, never model memory.
- Narrator is labelled "AI portrayal of <author>". Stock voices only, never
  cloned. No invented quotes or biography.
- Never attribute a view to a real critic without a stored source.
- Never let a model generate product or source URLs.

## Engineering
- Secrets in Wrangler secrets and .dev.vars, never in git.
- Pipeline stages are resumable and idempotent, with retries and logs.
- Mobile-first, with loading, empty and error states.
- Tests for the rights check, pipeline stages, quota guards and core endpoints.
