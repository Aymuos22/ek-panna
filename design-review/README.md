# KITABE direction studies

This is an isolated design review, not an app route or production redesign.

Run from the repository root:

```sh
python3 design-review/serve.py
```

Open http://127.0.0.1:8766/design-review/report.html for the ten findings, screenshot comparisons, recordings and validation.
Open http://127.0.0.1:8766/design-review/index.html for the working A/B studies.
The server binds only to localhost. Noto fonts and the existing portrait are served from the local project.

The review uses the existing `dist/client` build, read-only browser fixtures based on the local catalogue/draft, and an existing local scene image. It does not call the live backend. Full-size captures are in `evidence/before`; prototype captures in `evidence/prototypes`. Recordings are silent.

Scope: opening and one book page, with a minimal Contents bridge. No application links, production styles, backend, API, package manifest or lockfile changed. The three motion durations and two easings are isolated in the study stylesheet; their production home will be `src/app/index.css` after approval.

The complete page bend, traveling cover/title/portrait, player, card stack, all genre ornaments and state illustrations are subsequent implementation work. The textile pattern is deterministic from genre/language and uses abstract leaves and stitch-like lines. It is an original geometric study inspired by block-print repetition, not a claimed reproduction of a specific craft tradition.

Validation: see `evidence/prototype-checks.json` and Lighthouse JSON reports. Desktop requestAnimationFrame cadence is not proof of Android frame rate. App tests were attempted but could not start because the copied dependencies lack a Rolldown native binding. Vite/Wrangler startup also failed in esbuild. No live services were used.

Awaiting the user's art-direction choice. Then propose the implementation plan and wait for approval. Do not push or deploy.
