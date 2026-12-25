# Phase 0 findings (25 Dec 2026)

Status: **from docs and mock runs only. No real API call has been made.**

## Free limits (Cloudflare docs)
| Service | Free limit | Decision |
|---|---|---|
| R2 | 10 GB, but needs a subscription checkout | Not used |
| KV | 1 GB, 1,000 writes/day, 100,000 reads/day, 25 MiB per value | File storage, behind an interface |
| D1 | 500 MB per database, 5 GB per account | Fine |
| Queues | 10,000 operations/day, 24 h retention | Fine |
| Workflows | 10 ms CPU per step, network waiting not counted; 1,024 steps; 1 MiB step result; state kept 3 days | Keep progress in D1; needs the deployed test |
| Workers | 100,000 requests/day, 10 ms CPU, 50 external subrequests | One external call per step |
| Workers AI | 10,000 Neurons/day, resets 00:00 UTC | About 80 images/day |

flux-2-klein-4b: 104.2 Neurons per image up to 1 MP, plus 21.48 per input MP (about 6 per reference image).

## Sarvam (docs; INR, excluding GST)
- sarvam-105b: 10 in / 25 out per 1M tokens, introductory until the end of 2026. 128K context, JSON schema output.
- bulbul:v4-flash: 2 per 1,000 characters. 2,500 per REST request, 3,500 per streaming request. Streaming returns raw audio, so no base64 decoding.
- mayura:v1: 2 per 1,000 characters, 1,000 per request, 60 requests/min.
- Both cover the same 11 languages: en, hi, bn, gu, kn, ml, mr, od, pa, ta, te.

## Cost estimate per book (not measured)
Assumes 10,500 characters for the story and teaser.
- Original language: about 21 for TTS, plus LLM usage (unmeasured).
- Each further language: about 42 (TTS 21, translation 21).
- All 11 languages: about 450, plus LLM usage.

## Not proven yet
1. Quality of the Hindi summary and the Bengali translation.
2. Voice choice, and real audio length per character.
3. Whether the character looks like Premchand and stays consistent across scenes.
4. Whether decoding an image, or chunking a novel, fits in 10 ms CPU. Local runs do not enforce the limit.
   Fallbacks: stream the raw response to KV; a worker on the laptop.
5. Real token use and cost.

## To finish Phase 0 later
1. Put `SARVAM_API_KEY` and a random `SPIKE_TOKEN` in `.dev.vars`; run `npx wrangler login`.
2. In `spikes/`: `MODE=live npm run sarvam` (estimate 4.48, cap 10).
3. Deploy `worker/`, set both values as Worker secrets, then run `images` and `probes` with `MODE=live WORKER_URL=...`.
4. Delete the test Worker, its Workflow and its KV namespace.
