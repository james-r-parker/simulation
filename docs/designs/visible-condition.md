# Visible condition and feeding grounds

**Status:** Proposed - Read energy and food density at a glance.
**Validated:** 5994f869 (2026-12-12)
**Scheduled by:** [ambient-display.md](ambient-display.md) step 4 - After life histories, before mobile polish.
**Depends on:** [life-stories.md](life-stories.md), [crisp-renderer.md](crisp-renderer.md)

### Phase 1 - Read energy and food density at a glance

**Targets:** browser.frame_p95_ms, browser.draw_cpu_p95_ms

Serve Condition changes the walk and Leave a dying patch. Keep family hue, pick radius, collision radius,
inspection overlays and actual motion intact. Use existing energy dimming as the control.

| View                           | Signal                                                                                     | Rendering contract                                                                                                                                                                                |
| ------------------------------ | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Body at least 16 CSS px across | Existing packed energy component in [agents-pack.js](../../js/app/renderer/agents-pack.js) | A thin inner rim covers the lower third of the silhouette. Opacity rises linearly from zero at energy 0.5 to 0.35 at zero. Clamp inputs. Suppress on missing data.                                |
| Body below 16 px               | Existing family colour and brightness                                                      | Fade rim between 16 and 24 px to full effect. No extra markers at world zoom.                                                                                                                     |
| Habitat                        | Live flora positions from [packFood](../../js/app/renderer/food-pack.js)                   | Count plants in 128 world-unit square cells, excluding carcasses. Blend density across adjacent cells. Ground luminance rises by at most 8% at eight plants per cell. Empty cells return to base. |

Use the same world origin for both pack paths. Fill a reusable grid once per accepted snapshot.
Clear it on reset, resize only on world dimensions changing and reject stale sequence numbers.
Apply the field to the existing ground shading, before overlays. Preserve temperature and lens palettes.
No new per-body draw, per-frame object, RNG, or worker ownership transfer of a live array.
Show current density only. A sparse patch alone carries no claim of recent grazing.

## Delivery requirements

| Concern                 | Names                                                                                                                                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Architecture            | New js/app/renderer/condition-cues.js maps energy and density. Wire createAgentDraw and the ground layer, with identical main and pack worker input.                                           |
| Unit tests              | `test/app/renderer/condition-cues.test.js` pins energy endpoints, zoom transition, boundary cells, carcass exclusion and reset.                                                                |
| Headless e2e            | Run `scripts/check.sh --only eval-smoke`. Compare seed 1 default replay at 10000 ticks against the parent commit for identical worldHash.                                                      |
| Performance budget      | At 1000 agents, 3840x2160 and 240 Hz, compare with `bench/browser-baseline.json` before and after. Frame p95 <= 4.4 ms, draw CPU p95 <= 2.5 ms, GPU p95 <= 3 ms, no added long tasks.          |
| Evolution metrics       | N/A - observation only. No fitness, archive, training, detector promotion or rulesHash change.                                                                                                 |
| Determinism             | No RNG draws. Replay identical ordered inputs for identical rows. Capture timing belongs to the recording. Seed alone cannot reproduce camera input.                                           |
| Config and persistence  | No rule, flag, save, champion or IndexedDB change. Clear transient state on world replacement.                                                                                                 |
| Logging and diagnostics | Use appLog warn condition.invalid once per world with tick and invalid lane. Fall back to unmodified shading. Replay with `npm run replay -- --seed 1 --ticks 10000` and the recorded fixture. |
| Browser compatibility   | Desktop Chromium WebGPU and forced WebGL2, Firefox WebGL2, check narrow layout at 360 CSS px. Preserve worker buffer ownership.                                                                |
| Docs                    | Update visible-condition.md, ambient-display.md and regenerate the design index. Retain the contracts as built.                                                                                |
| Verification            | Run `scripts/check.sh --fix --quick`, the named fixtures and the verification below.                                                                                                           |

## Task breakdown

### Phase 1 - Read energy and food density at a glance

| #   | Task                                                                                                                                                                                | Nature      | Depends on |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------- |
| T1  | Implement pure mappings and grid fill against a naive count in the named tests.                                                                                                     | [judgement] | -          |
| T2  | Wire the energy component into the body material. Test unchanged family RGB input, bounds and pick radius.                                                                          | [judgement] | T1         |
| T3  | Carry the grid through both pack paths. Pin stale delivery, reset and byte parity in test/app/condition-pack.test.js.                                                               | [judgement] | T2         |
| T4  | Integrate ground shading. Add browser fixtures for dense, grazed, empty and lens views. Check overlay contrast and zero changed hit tests.                                          | [judgement] | T3         |
| T5  | Fresh conformance review of the full diff in parallel with scripts/check.sh. Attach verification evidence, mark Phase 1 built, move Status to Implemented and regenerate the index. | [judgement] | T4         |

## Verification

Compare parent and candidate using the same 20 paired views, ten body pairs and ten patch pairs.
Hide the HUD and randomise side by odd/even fixture index. Two independent readers identify the lower reserve
or sparser patch. Require at least 8/10 correct per category per reader and no decline against the parent.
Attach misses and frame readings for both backends. Keep failed cues out of the default and revise the mapping.
