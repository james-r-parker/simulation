# Scene fidelity and unexpected behaviour

**Status:** Proposed - Audit ordinary viewing and surface unusual moments.
**Validated:** 5994f869 (2026-12-12)
**Scheduled by:** [ambient-display.md](ambient-display.md) step 2 - After T41 to T44, before changing the presentation.
**Depends on:** [ambient-display.md](ambient-display.md) Phase 8 only

### Phase 1 - Audit ordinary viewing and surface unusual moments

**Targets:** browser.frame_p95_ms, browser.draw_cpu_p95_ms

Keep three separate samples. A winning reel clip measures potential. An unselected window measures ordinary viewing.
An unusual moment is a candidate for review. None of these updates fitness or automatically verifies a detector.

### Viewing protocol

Use live defaults, seeds 1 to 16, normal speed, 1440p, idle director and no manual follow.
After 60 seconds of warm-up record the next ten minutes per seed in consecutive ten-second windows.
Repeat the same protocol on the comparison build. Record build, resolved Phase 8 manifest, camera samples,
start and end tick, visible subject ids and recording gaps. Exclude interrupted windows and report their count.
Stream window records to the local export. Retain video only for windows 6, 18, 30, 42 and 54 (one-based),
the existing reel and up to three unusual clips per seed. Stop cleanly on unavailable recording and report missing footage.

Use [sceneRows](../../js/app/scene-counters.js) for display summaries. Capture individual signals at
`bumpScene` before aggregation. Match by world, event tick in the half-open window and visible subject.
Score only chase, abort and refuge signals with a resolvable visible agent. Report other signals separately.
At the 100 ms reel sample cadence project the agent centre through the current camera and require it inside the viewport.
Resolve abort positions by genome from the frame even when signal coordinates are missing.
Sample role, radius, position and nearest herd distance for the followed subject from the same frame.
A handoff, missing sample or off-screen subject excludes the window from discovery only.
Keep [noteSceneFrame](../../js/app/scene-frame.js) estimates separate from headless truth.

| Measure     | Definition                                                                                                                                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Coverage    | Valid windows containing at least one visible signal divided by valid windows                                                                                                                                             |
| Repetition  | Adjacent valid windows with identical nonempty dominant scene and subject divided by adjacent valid pairs. Most signals wins, then earliest tick and scene id.                                                            |
| Quiet span  | Longest consecutive signal-free run in seconds. Reset on missing video or a gap.                                                                                                                                          |
| Recognition | Two readers independently label shuffled clips with scene, subject and outcome before seeing detector labels. Count a match only if both agree with the label and the subject is visible. Report disagreement separately. |

Review chase (closing then contact or escape), abort (visible pursuit breaks before contact) and refuge
(threatened prey enter cover) first. Include no-scene and unclear labels. Test planted collisions and idle proximity
as negatives. For each scene require 16 labelled examples across at least eight seeds and 80% matches before
using a clip as quality evidence. Otherwise list misses or insufficient data. Report ordinary and best clips separately.
The trained detector still follows the registry verification process. Freeze baseline distributions before proposing
camera changes. Compare per-seed paired differences, with missing pairs excluded and counted.

### Discovery

For each fully observed ten-second subject window, compute stationary sample fraction (less than one body radius
of travel per second), fraction within five radii of a herd and observed meal count.
Compare within role and zoom band (below or at least 16 CSS px diameter) against the previous 128 complete windows.
Use the first sample for the zoom band. Require 32 references. Score each feature by twice the absolute distance of its midrank percentile from 0.5.
Keep the largest feature score above 0.95 per candidate. Break ties by earliest tick then id.
Exclude repeat subjects for 60 seconds and cap retained clips at three, replacing the lowest score only on improvement.
Report the feature, counts and reference range. A novel label requires human inspection.
Use the Phase 8 cut path with the window end as the cut boundary. Do not redirect the live camera.

## Delivery requirements

| Concern                 | Names                                                                                                                                                                                                           |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Architecture            | New js/app/scene-audit.js and js/app/unusual-window.js consume existing reel samples during an explicit local review session. New scripts/scene-review.mjs reads exported rows.                                 |
| Unit tests              | `test/app/scene-audit.test.js` pins half-open edges, invisible subjects, interrupted windows, repetition and missing pairs.                                                                                     |
| Headless e2e            | Run `scripts/check.sh --only eval-smoke`. Compare seed 1 default replay at 10000 ticks against the parent commit for identical worldHash.                                                                       |
| Performance budget      | At 1000 agents, 3840x2160 and 240 Hz, compare with `bench/browser-baseline.json` before and after. Frame p95 <= 4.4 ms, draw CPU p95 <= 2.5 ms, GPU p95 <= 3 ms, no added long tasks.                           |
| Evolution metrics       | N/A - observation only. No fitness, archive, training, detector promotion or rulesHash change.                                                                                                                  |
| Determinism             | No RNG draws. Replay identical ordered inputs for identical rows. Capture timing belongs to the recording. Seed alone cannot reproduce camera input.                                                            |
| Config and persistence  | No rule, flag, save, champion or IndexedDB change. Clear transient state on world replacement.                                                                                                                  |
| Logging and diagnostics | Use appLog warn review.gap with seed, tick and cause. CLI rejects incompatible manifests and duplicate keys with nonzero exit. Replay with `npm run replay -- --seed 1 --ticks 10000` and the recorded fixture. |
| Browser compatibility   | Desktop Chromium WebGPU and forced WebGL2, Firefox WebGL2, check narrow layout at 360 CSS px. Preserve worker buffer ownership.                                                                                 |
| Docs                    | Update scene-review.md, ambient-display.md and regenerate the design index. Retain the contracts as built.                                                                                                      |
| Verification            | Run `scripts/check.sh --fix --quick`, the named fixtures and the verification below.                                                                                                                            |

## Task breakdown

### Phase 1 - Audit ordinary viewing and surface unusual moments

| #   | Task                                                                                                                                                                                            | Nature      | Depends on |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------- |
| T1  | Implement the window reducer and a naive fixture for counts, quiet spans and ties.                                                                                                              | [judgement] | -          |
| T2  | Add bounded unusual-window ranking. Test constant inputs, cold start, ties, cooldown and eviction in test/app/unusual-window.test.js.                                                           | [judgement] | T1         |
| T3  | Connect the existing recorder to a local review action in Reel. Test cuts, unavailable recording, reset and URL release in test/app/review-recording.test.js.                                   | [judgement] | T2         |
| T4  | Add the offline reader with --manifest, --labels and --json paths. Document version 1 rows and usage in docs/commands.md. Test blind label joins and missing data in test/scene-review.test.js. | [judgement] | T3         |
| T5  | Add planted chase, abort, refuge and negative browser fixtures. Export a shuffled blind playlist with the answer key in a separate file.                                                        | [judgement] | T4         |
| T6  | Fresh conformance review of the full diff in parallel with scripts/check.sh. Attach verification evidence, mark Phase 1 built, move Status to Implemented and regenerate the index.             | [judgement] | T5         |

## Verification

Four valid windows with chase A, chase A, quiet, quiet give 50% coverage, 1/3 repetition and 20 seconds quiet.
Round-trip a fixture from recording to blind scoring. Verify no capture when inactive. Measure both inactive and
active costs. Coordinator records the 16-seed viewing baseline separately before presentation work.
An unreadable scene remains unverified even when its recording pipeline passes.
