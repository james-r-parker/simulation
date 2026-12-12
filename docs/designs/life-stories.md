# Life histories and family continuity

**Status:** Proposed - Follow a life and its descendants.
**Validated:** 5994f869 (2026-12-12)
**Scheduled by:** [ambient-display.md](ambient-display.md) step 3 - After scene review, extend the inspector and Families tab.
**Depends on:** [scene-review.md](scene-review.md)

### Phase 1 - Follow a life and its descendants

**Targets:** browser.frame_p95_ms, browser.draw_cpu_p95_ms

Extend the recent strip from [noteLife](../../js/app/life-line.js) and the existing Families view.
The journal records observed events only. Preserve the strip and its ordering.
Use a preallocated circular table of 4096 entries. Store world generation, tick, event ordinal, subject genome,
other genome if known, lineage if known and event kind. Use the decoded effect order, including equal-tick twins.
Record each effect once at ingestion. Repainting or seeking a clip never appends rows.
Copy scalars before returning snapshot buffers. Key a life by generation and genome id, never slot.
Clear all indexes on a new world or backwards live tick.

- Inspector expands to the last 12 observed events in tick order. Reuse born, birth, meal, mate, given and
  received bite and kill codes. Add death with its actual cause. A bite alone never counts as a kill.
  Mark the first retained tick, gaps and eviction explicitly. BORN carries the mother in field c. Label the tree maternal and never infer a father from proximity or mate events.
- Families opens a three-generation view from a selected life. Traverse recorded maternal birth edges twice,
  deduplicate by life, sort by birth tick then id and show the first 24 with overflow count.
  A family colour alone establishes no parentage. Show distinct observed children, grandchildren and last sighting.
  Call a body alive only when present in a current complete population snapshot. Otherwise show recorded death or unknown.
- Follow a living relative through the existing follow action after resolving its id again. A stale target leaves
  the camera unchanged. Preserve the existing automatic death handoff and allow return to the pinned life.
  Open an existing reel clip only when subject, generation and tick range match. Label missing footage.
  Refresh the open panel at most twice per second. No scans of the journal while closed.

## Delivery requirements

| Concern                 | Names                                                                                                                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Architecture            | New js/app/life-journal.js and js/app/ui/life-story.js. Feed plain rows through interface-insights.js, keeping scene and sim imports out of UI.                                       |
| Unit tests              | `test/app/life-journal.test.js` pins wrap, same-tick siblings, reused slots, stale generations and deduplicated grandchildren.                                                        |
| Headless e2e            | Run `scripts/check.sh --only eval-smoke`. Compare seed 1 default replay at 10000 ticks against the parent commit for identical worldHash.                                             |
| Performance budget      | At 1000 agents, 3840x2160 and 240 Hz, compare with `bench/browser-baseline.json` before and after. Frame p95 <= 4.4 ms, draw CPU p95 <= 2.5 ms, GPU p95 <= 3 ms, no added long tasks. |
| Evolution metrics       | N/A - observation only. No fitness, archive, training, detector promotion or rulesHash change.                                                                                        |
| Determinism             | No RNG draws. Replay identical ordered inputs for identical rows. Capture timing belongs to the recording. Seed alone cannot reproduce camera input.                                  |
| Config and persistence  | No rule, flag, save, champion or IndexedDB change. Clear transient state on world replacement.                                                                                        |
| Logging and diagnostics | Use appLog warn story.gap once per discontinuity with seed, tick and genome. Label incomplete rows. Replay with `npm run replay -- --seed 1 --ticks 10000` and the recorded fixture.  |
| Browser compatibility   | Desktop Chromium WebGPU and forced WebGL2, Firefox WebGL2, check narrow layout at 360 CSS px. Preserve worker buffer ownership.                                                       |
| Docs                    | Update life-stories.md, ambient-display.md and regenerate the design index. Retain the contracts as built.                                                                            |
| Verification            | Run `scripts/check.sh --fix --quick`, the named fixtures and the verification below.                                                                                                  |

## Task breakdown

### Phase 1 - Follow a life and its descendants

| #   | Task                                                                                                                                                                                | Nature      | Depends on |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------- |
| T1  | Implement typed journal and read APIs with wrap and reset tests.                                                                                                                    | [judgement] | -          |
| T2  | Wire effect ingestion and death attribution. Test repeated frames, bite roles and missing parent ids against decoded fixtures.                                                      | [judgement] | T1         |
| T3  | Build the inspector timeline and clip lookup. Test ordering, empty state and wrong-world clip rejection in test/app/ui/life-story.test.js.                                          | [judgement] | T2         |
| T4  | Extend Families with bounded traversal and live follow. Test shared descendants, stale clicks, keyboard return and preserved handoff in test/app/story-follow.test.js.              | [judgement] | T3         |
| T5  | Fresh conformance review of the full diff in parallel with scripts/check.sh. Attach verification evidence, mark Phase 1 built, move Status to Implemented and regenerate the index. | [judgement] | T4         |

## Verification

Pin a mother, observe two births and a death, follow a child and return. Compare displayed ticks with the fixture.
Replace the world with reused ids. Expect zero inherited rows. Push 4097 entries and check the gap label.
Read frame budgets with drawer closed and open. No family extinction claim follows from history eviction.
