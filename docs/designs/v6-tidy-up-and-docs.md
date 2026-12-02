# v6 tidy-up and docs

**Status:** In progress - Phase 1 built: the legacy app, its tooling and the superseded policies are gone and a `conventions` rule keeps them out; Phase 2 (the screenshots script, the README rewrite with screenshots and the final docs audit) is still to build: `scripts/screenshots.mjs` does not exist, and the README is kept current by the periodic audits meanwhile.
**Validated:** 93e0b0b9 (2026-12-02)
**Scheduled by:** [agent-workflow.md](agent-workflow.md) step 1 - the last legacy and docs tasks (T7 to T10), after the context diet has moved the docs
**Depends on:** [worker-and-renderer.md](worker-and-renderer.md), [improvement-loop.md](improvement-loop.md)

The final stage of the v6 modernisation. [worker-and-renderer.md](worker-and-renderer.md) Phase 5 deletes the legacy
app's files; this doc removes everything the legacy app left behind in the tooling, tests and docs, makes sure none
of it can come back, and leaves the repo documented for a reader who has never seen the old app.

## Legacy sweep

Everything that exists only because the legacy app existed goes:

| What                                         | Where it lives                                                                                                                                                      |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The legacy line budget and its convention    | `legacyLines` in `scripts/quality-baseline.json`; the budget check in `scripts/check-conventions.sh`                                                                |
| The dev-only frame probe for the legacy loop | `js/dev/perf-probe.js`, its test, and the `js/dev` entries in `eslint.config.js` and `tsconfig.json`                                                                |
| `--app legacy` in the browser measurement    | `scripts/browser-perf.mjs`; the legacy fallback-adapter wording; its tests                                                                                          |
| Legacy-only ignores and scopes               | `.prettierignore`, the ESLint ignores, the dependency-cruiser exclusions, the jscpd and coverage scopes                                                             |
| Allowlisted legacy console errors            | `test/browser/known-console-errors.json` entries for the legacy GPU paths                                                                                           |
| Legacy wording in instructions               | `AGENTS.md` (the "legacy implementation" paragraph, Where-things-are rows, the legacy-files size limit, Debugging), `CLAUDE.md`, the skills under `.claude/skills/` |
| Root docs written for the legacy app         | `DEPLOY.md` rewritten for the new build; any `*.README.md` left anywhere                                                                                            |
| Dependencies only the legacy app used        | `package.json`; each removal checked against `rg` over `js/`, `scripts/` and `test/`                                                                                |

`bench/legacy-baseline.json` stays: it is the measured "before" that the v6 browser numbers are compared with, and
the README quotes it. [legacy-audit.md](legacy-audit.md) stays as a `Reference` doc: it records why each part was
replaced.

A new `conventions` rule keeps the legacy app out: it fails when any of the deleted paths reappears, when a file
under `js/` sits directly in `js/` rather than in `js/sim/`, `js/evo/`, `js/worker/` or `js/app/`, or when
`AGENTS.md`, `README.md` or a skill uses the word "legacy" outside a link to `legacy-audit.md` or
`bench/legacy-baseline.json`.

## Docs

- Every design doc's status line matches its code (see Decisions: the Build queue stays). The `audit-docs` skill runs
  over every doc, and every fix it proposes is applied or recorded as a `Reference` note.
- `README.md` at the repo root is rewritten for someone meeting the project for the first time:
    - what Blob Evolution is and what to watch for, with a looping hero clip of a real director moment;
    - screenshots of the main view, the stats panel with population and lineage charts, the inspector on a selected
      agent, and the event ticker;
    - how to run it (`npm ci`, `npm run dev`), train champions (`npm run train`), run evals and replays;
    - how it is built: the sim core, evolution, the worker and the renderer, in one diagram and a paragraph each,
      linking the design docs;
    - the before-and-after numbers: `bench/legacy-baseline.json` against `bench/browser-baseline.json`, and the
      eval baselines;
    - links to `AGENTS.md` for contributors and agents.
- `AGENTS.md`, `CLAUDE.md`, `DEPLOY.md`, `docs/designs/sim-notes.md` and every skill describe the repo as it is.

### Screenshots

`scripts/screenshots.mjs` (`npm run screenshots`) makes the README's images reproducible, at the look the app has on a
GPU.

- It runs the app through `withBrowserSession` (`scripts/lib/browser-session.mjs`): the Vite dev server and
  Playwright's Chromium, or a running Chrome with `--cdp=<url>` like `scripts/browser-perf.mjs`. A GPU Chrome through
  `--cdp` gives the real look; Playwright's Chromium draws through WebGL2 on SwiftShader.
- It opens `?seed=<n>&speed=8` (seed default 7) at a fixed viewport of 1920 x 1080 and a device scale factor of 1,
  waits until the world is within 200 ticks of the target (tick default 20000), pauses with `Space`, and steps to
  the target exactly with `Shift+Period` (ten ticks) and `Period` (one), reading the help drawer's tick after each (`__blob.tick` holds the last stats message's tick, which a paused or
  stepped world never updates). There is no
  moment link to seek to; the pause and step keys reach the same tick on every run.
- It captures each view: `docs/images/overview.webp` (the main view, drawers closed), `charts.webp` (the charts
  drawer, `C`), `inspector.webp` (the inspector on the holder of the insights drawer's "longest life" record, reached by
  following it and clicking it) and `insights.webp` (the
  insights drawer, `D`). Playwright captures a PNG and the script re-encodes it in the page with
  `canvas.toBlob('image/webp', 0.9)`. Each image is under 400 KB; the script fails naming any file over that size.
- The hero is `docs/images/hero.webp`, a 6 s looping clip of the director on a real moment. The script runs
  `npm run director:dry -- --seed <hero seed> --ticks 30000 --json` (`--hero-seed`, default 3), takes the
  highest-scoring `pack-kill`, `kill`, `smoke-escape`, `first-kill` or `escape` shot, reaches a tick 6 s of simulated time before it as above with `?tv=1`, resumes, records through
  the app's clip recorder (`Shift+P`, `canvas.captureStream`) as `docs/images/hero.webm`, and converts the first 6 s
  with `ffmpeg` to a looping animated WebP 960 px wide, under 3 MB. The hero step needs a GPU renderer (the WebGPU
  backend, not the WebGL2 fallback) and `ffmpeg` on the `PATH`; it exits 1 naming what is missing, and `--no-hero`
  skips it.
- The stills are taken at an exact tick of a fixed seed and viewport, so the world in them is the same on every run;
  the charts, ticker and drawers sample on frame time, so a rerun's pixels can differ. The script prints each file's
  size and tick, and a rerun is committed only when the look has changed.

## Decisions

| Decision                                                                                                                                        | Reason                                                                                                                                                                                               | By                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| The screenshots pin `quality=0` and `scale=1` (superseded 2026-12-02, below)                                                                    | Under SwiftShader the app started at quality 2 (no bloom) at half resolution, so screenshots from the default Playwright path would show the wrong look                                              | Specialist review       |
| Capture at 1920x1080 and store WebP                                                                                                             | The real look is 4K with bloom; 1600x900 PNGs under 400 KB lose it, and WebP keeps the glow inside the size limit                                                                                    | Specialist review       |
| The hero is a looping clip of a director moment chosen by `director:dry`                                                                        | A still of a black field with specks does not sell the project; the director's moment finder already picks real kills and escapes                                                                    | Specialist review       |
| The screenshot views load through a moment link and `seek`                                                                                      | A moment link reproduces a world to a tick in Chromium without running the app at top speed                                                                                                          | Specialist review       |
| Revalidation (2026-12-02): the views reach their tick by running at x8, pausing and stepping, not by a moment link; `quality=0&scale=1` dropped | The app has no `tick`, `quality` or `scale` parameter and no `seek`; the crisp renderer has no quality tiers or half-size drawing. Stepping reaches the exact tick with the keys the app already has | Coordinator, 2026-12-02 |
| The stills are not byte-stable across reruns                                                                                                    | The charts and drawers sample on frame time, so pixels vary while the world is the same; a rerun is committed only when the look changed                                                             | Coordinator, 2026-12-02 |
| The views are overview, charts, inspector and insights                                                                                          | The stats panel and event ticker of the original plan became the charts drawer, the insights drawer and the HUD ticker (ambient-display.md)                                                          | Coordinator, 2026-12-02 |
| The hero has its own seed (`--hero-seed`, default 3) and also takes `first-kill` and `escape` shots                                             | `director:dry` over 30000 ticks finds no `pack-kill`, `kill` or `smoke-escape` on seeds 1, 2, 3 or 7; seed 3 gives a `first-kill` at tick 3914                                                       | Coordinator, 2026-12-02 |
| T9 brings each doc's status line up to date rather than closing every doc and emptying the Build queue                                          | Six lead docs (fair chase, world balance, throughput, training, the app) were queued after this doc was written; their work is years of sessions, not a docs pass                                    | Coordinator, 2026-12-02 |

## Phases

### Phase 1 - Legacy sweep (built)

Removal and a guard; no behaviour changes, and the golden hashes did not move. No dependency was removed: `three`, `uplot` and the
dev tools are all used by the new app and scripts. `js/evo/policies/map-elites-v1.js` stays as the engine `map-elites-v6` is
built on, and the random-genome brain moved to `js/evo/policies/random-brain.js`.

- Everything in the Legacy sweep table removed, and the new `conventions` rule with its tests.
- `scripts/check.sh` green with lint, typecheck and Prettier covering every file under `js/`, `scripts/` and `test/`.

### Phase 2 - Docs and screenshots

**Targets:** none - documentation

- `scripts/screenshots.mjs`, the four stills and the hero clip in `docs/images/`.
- The rewritten `README.md`, and every doc and skill brought up to date.

## Delivery requirements

| Concern                 | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Architecture            | No new runtime code. Phase 1 deletes the files in the Legacy sweep table and adds a rule to `scripts/check-conventions.sh`. Phase 2's `scripts/screenshots.mjs` also calls `scripts/director-dry.mjs` (built in [worker-and-renderer.md](worker-and-renderer.md) Phase 4) and writes `docs/images/*.webp` and `hero.webm`                                                                                                                                                                                                                                                                                      |
| Unit tests              | Phase 1: `test/check-conventions.test.js` - a recreated legacy path, a file directly under `js/`, and "legacy" in `AGENTS.md` outside the allowed links each fail `conventions` in a temporary copy of the repo; the allowed links pass. Phase 2: `test/screenshots.test.js` pins argument parsing and the size check `test/screenshots.test.js` also pins the viewport 1920x1080, the step plan from a tick to the target, the 400 KB limit on WebP, the hero step's choice of the highest-scoring moment from a hand-built shot list, and the exit-1 messages for a software renderer and a missing `ffmpeg` |
| Headless e2e            | N/A - no simulation change; the golden test from [headless-sim-core.md](headless-sim-core.md) must still pass unchanged, proving the sweep touched no sim behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Performance budget      | N/A - no runtime change; `bench-check` and the browser numbers from [worker-and-renderer.md](worker-and-renderer.md) must stay within their budgets                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Evolution metrics       | N/A - no change to agents, fitness or selection; `eval-smoke` must still pass                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Determinism             | Screenshots use a fixed seed, tick and viewport so reruns are stable; no simulation RNG change The hero's moment comes from `director:dry` at the screenshot seed, so it is the same moment on every run                                                                                                                                                                                                                                                                                                                                                                                                       |
| Config and persistence  | No `createConfig` keys or IndexedDB change. `package.json` loses dependencies only the legacy app used and gains the `screenshots` script; `scripts/quality-baseline.json` loses `legacyLines`                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Logging and diagnostics | `scripts/screenshots.mjs` prints each image path, its size and the tick it was taken at, and exits 1 naming a missing view or an oversized image                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Browser compatibility   | The stills work under Playwright's Chromium on WebGL2; the real look and the hero need a GPU Chrome through `--cdp`, and the hero needs `ffmpeg`                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Docs                    | `README.md` rewritten with screenshots; `AGENTS.md`, `CLAUDE.md`, `DEPLOY.md`, `docs/designs/sim-notes.md`, every skill and every design doc's status brought up to date; this doc becomes `Implemented` when Phase 2 lands `README.md` embeds `docs/images/hero.webp` as its hero                                                                                                                                                                                                                                                                                                                             |
| Verification            | `scripts/check.sh` green at tiers 2 and 3; the steps in Verification below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

## Task breakdown

### Phase 1 - Legacy sweep (built)

| #   | Task                                                                                                                                                                       | Nature       | Depends on         |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------------ |
| T1  | (built) Inventory every legacy trace with `rg -i legacy` and the Legacy sweep table; list each in the PR body with its fate                                                | [judgement]  | -                  |
| T2  | (built) Remove the legacy tooling: `legacyLines` and its check, `js/dev/perf-probe.js`, `--app legacy`, the legacy ignores and scopes, the console-error allowlist entries | [mechanical] | T1                 |
| T3  | (built) Remove dependencies only the legacy app used, each checked with `rg`                                                                                               | [mechanical] | T1                 |
| T4  | (built) Add the `conventions` guard against legacy paths, stray `js/` files and "legacy" wording, with `test/check-conventions.test.js`                                    | [judgement]  | T2                 |
| T5  | (built) Update `AGENTS.md`, `CLAUDE.md` and the skills to drop legacy wording                                                                                              | [mechanical] | T2, T3             |
| T6  | (built) Conformance review of Phase 1                                                                                                                                      | [judgement]  | T1, T2, T3, T4, T5 |

### Phase 2 - Docs and screenshots

| #   | Task                                                                                                                                                                                                                                  | Nature      | Depends on |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------- |
| T7  | Add `scripts/screenshots.mjs`, `npm run screenshots` and `test/screenshots.test.js`: the 1920x1080 stills at an exact tick (pause and step), WebP re-encoding, and the director-moment hero clip; commit the four stills and the hero | [judgement] | T6         |
| T8  | Rewrite `README.md` with the screenshots, the architecture diagram and the before-and-after numbers                                                                                                                                   | [judgement] | T7         |
| T9  | Run the `audit-docs` skill over every doc and apply its fixes; update `DEPLOY.md` and `docs/designs/sim-notes.md`; make every design doc's status line true                                                                           | [judgement] | T8         |
| T10 | Conformance review of Phase 2                                                                                                                                                                                                         | [judgement] | T7, T8, T9 |

## Verification

1. `rg -il legacy -g '!docs/designs/legacy-audit.md' -g '!bench/legacy-baseline.json'` finds nothing outside the
   allowed links, and `scripts/check.sh --only=conventions` fails when `js/game.js` is recreated.
2. `scripts/check.sh --tier 3` is green and the golden `worldHash` is unchanged.
3. `npm run screenshots -- --no-hero` twice in a row prints the same tick for each still; `npm run screenshots -- --cdp=http://127.0.0.1:9222` on the GPU Chrome writes `docs/images/hero.webp`, which loops and shows a captioned director shot of a kill, an escape or a smoke escape.
4. `README.md` shows the hero and the four screenshots on GitHub, and every link in it resolves.
5. Every design doc's status line matches its code (`audit-docs`).
