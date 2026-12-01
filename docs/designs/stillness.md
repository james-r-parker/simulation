# Stillness

**Status:** Implemented - Phases 1 to 3 are built: the detectors and E210 baseline; a still body reads at half proximity beyond 40% of view (`stillFaint` 0.5, `stillSpeed` 0.1, `stillNear` 0.6; E303 screen, E304 keep rule), adopted as a harmless realistic mechanism with no Done metric reading better.
**Depends on:** [honest-budgets.md](honest-budgets.md), [training-stages.md](training-stages.md)

A ray reports a body by its class and its proximity, `1 - distance / range`: the sense kernel (`wasm/src/sense.rs`) finds each ray's nearest hit and `writeRay` in `js/sim/ray-march.js` writes its proximity. A body that stands still reads exactly as one that runs. So holding still hides nothing: an ambusher at the rocks is seen as early as a courser, and a prey that freezes gains nothing over one that flees. The scene table asks for both ([principles.md](../principles.md): "Same spec, different custom: one courser and one ambusher at the rocks"; "A real chase: losing sight is not the same as the prey ceasing to exist").

Scenes served: **Same spec, different custom**, **A real chase**, **Refuge**, **Call, or don't** (staying quiet and still is sometimes better), and the trait "Senses are local and lossy". No brain input is added and none is removed.

## Nature model

Sources are cited from memory and are to be checked before a number from them is relied on.

| Behaviour in nature                                                                                                               | Maps to                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Many predators detect prey by motion; a still animal against its background is found late (Lettvin et al. 1959; Cott 1940)        | A still body is fainter at range                                            |
| Fawns, hares and ground-nesting birds freeze as a first defence and flee only when the predator is close (Ydenberg and Dill 1986) | Freezing pays at range and fails up close: the faint read ends near the eye |
| Ambush predators (pike, mantises, cats in cover) hold still and strike from a short distance                                      | A still hunter is seen late by prey                                         |
| Moving costs concealment as well as energy: foraging and vigilance trade off (Lima and Dill 1990)                                 | Feeding on the move is the visible, risky state                             |

## Detectors

All computed by the eval observer; none is a reward.

| Metric                          | Direction      | Reads                                                                                                                                                                                                                  |
| ------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `eval.freeze_under_threat`      | watch (higher) | Mean per-prey difference in still-tick share with a current threat ray and without one, for prey with samples in both conditions; still uses `RING_SPEED` from `js/evo/style.js`                                       |
| `eval.freeze_survival_gain`     | higher         | Of completed contiguous current-threat-ray episodes, survival share when still at first sight minus survival share when moving; a ray loss ends an episode as survived, death while it remains ends it as not survived |
| `eval.ambush_kill_share`        | higher         | Of counted caught approaches, those whose hunter had been still for at least `AMBUSH_STILL_TICKS` (60) consecutive ticks before the approach opened                                                                    |
| `eval.first_sight_range.still`  | watch (lower)  | Phase 2: the mean range, as a share of view, at which a body that was still is first on another blob's rays                                                                                                            |
| `eval.first_sight_range.moving` | watch          | Phase 2: the same for a moving body                                                                                                                                                                                    |

## Phases

### Phase 1 - Detectors and baseline (built)

**Targets:** none - detectors only; `worldHash` and the golden cases are unchanged

The baseline is the shared run of [detector-baseline.md](detector-baseline.md), read once for every plan that has its prediction written.

The first three detectors. Prediction for the shared detector-baseline top-up, recorded in `evals/experiments.json` before that run: `eval.freeze_under_threat` is at or under 0 (threatened prey move more, not less), `eval.freeze_survival_gain` has a per-seed range that includes 0, and `eval.ambush_kill_share` is under 0.1. Phase 2 is built only if the prediction holds: if blobs already freeze or ambush with a gain, the world gives the reason and this doc closes with the detectors kept.

Baseline (`evals/power/defaults-floor-on-E210.json`, 128 seeds, 200000 ticks, `rulesHash` `38be2908ad820c86`):

| Metric                      | Mean      | Range                | Null     | MDE 16 | MDE 32 | MDE 64 | Seeds a verdict needs |
| --------------------------- | --------- | -------------------- | -------- | ------ | ------ | ------ | --------------------- |
| `eval.freeze_under_threat`  | -0.1121   | -0.2152 to 0.1729    | 0        | 0.5    | 0.5    | 0.3    | more than 64          |
| `eval.freeze_survival_gain` | 0.0008938 | -0.008615 to 0.01076 | 0        | -      | -      | -      | more than 64          |
| `eval.ambush_kill_share`    | 0.0005704 | 0 to 0.00533         | 0.007813 | 0.03   | 0.03   | -      | 16                    |

Verdict (E210): Prediction holds (`eval.freeze_under_threat` -0.1121 is at or under 0, `eval.freeze_survival_gain` 0.0008938 with a per-seed range of -0.008615 to 0.01076 (not a confidence interval) straddles 0, `eval.ambush_kill_share` 0.0005704 is under 0.1). Phase 2 is opened.

Re-read on the season 12 baseline (`evals/power/defaults-floor-on-E276.json`, 128 seeds, 200000 ticks; detector-baseline.md T9, 2026-11-26): the prediction still holds. `eval.freeze_under_threat` is -0.1132 (range -0.1904 to -0.03655, negative on every seed), `eval.freeze_survival_gain` is 0.0003716 with a per-seed range of -0.02373 to 0.009693 (straddles 0) and `eval.ambush_kill_share` is 0.001192 (maximum 0.01961), well under 0.1. Threatened prey move more, not less; the Phase 2 gate stays met.

### Phase 2 - A still body is fainter (built)

**Targets:** eval.chase_catch_share, eval.refuge_prey_use_under_threat, eval.style_separation

With `stillFaint` under 1, the proximity a ray reports for an agent body (its generic value and its class channel) is multiplied by a factor that depends on that body's speed and on the true proximity (`stillFactor` in `js/sim/still-sight.js`, applied in `writeRay`): 1 when its speed is at or above `stillSpeed` (a share of `maxVelocity`) or its proximity is at or above `stillNear`; otherwise it falls linearly with speed to `stillFaint` at rest. Food, rocks, walls, herds, scent and calls are unchanged. A bite, a call and smoke are unchanged, so a blob that calls or bites is not hidden by them, only by holding still.

| Arm       | `stillFaint` | `stillNear` | Reading                                            |
| --------- | ------------ | ----------- | -------------------------------------------------- |
| `control` | 1            | -           | Today                                              |
| `faint`   | 0.5          | 0.6         | A still body reads half as near beyond 40% of view |
| `hidden`  | 0.2          | 0.6         | A still body is almost unseen beyond 40% of view   |
| `close`   | 0.5          | 0.8         | The faint read reaches to 20% of view              |

| Done when                                                                                                                                                 | Stop when               |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `eval.freeze_survival_gain` or `eval.ambush_kill_share` is `better` on 16 seeds and `eval:compare --keep-rule` on 64 matched seeds reads no guard `WORSE` | Every arm reads `WORSE` |

The Done row was not met: no Done metric read `better` (E303 and E304 read `eval.ambush_kill_share` `no-difference`, its rise under the share bar). `faint` was adopted under Phase 3's rule for a harmless realistic mechanism.

Prediction for `E-ST-2` (`evals/screens/stillness.grid.json`, 16 floor-on seeds x 200000, written before the run): `eval.ambush_kill_share` rises from about 0.001 to 0.01 or more in `faint` and `hidden`, since a hunter that waits is now seen late; `eval.freeze_under_threat` moves up toward 0 as freezing starts to pay; `eval.freeze_survival_gain` reads above 0 in `hidden`; `eval.chase_catch_share` and the keep rule's guards read no worse. `hidden` moves the detectors most and `close` least. An arm whose Done metric reads `better` goes to the keep rule on 64 matched seeds (`E-ST-3`); an arm with no `better` is not a finalist.

Result of `E-ST-2` (E303, `evals/decisions/E-ST-2/results.md`): the prediction held in direction and failed in size. `eval.ambush_kill_share` rises from 0.0001 to 0.0008 (`faint`), 0.0018 (`hidden`) and 0.0007 (`close`), with the change's interval above 0 in `faint` and `hidden`, but no arm reaches 0.002 and every arm reads `no-difference`. Freezing does not pay yet. No guard reads worse and hunter presence is unchanged. No arm meets the Done row and none meets the Stop row, so Phase 3's rule applies: `faint` runs the keep rule on 64 matched seeds as `E-ST-3`.

Prediction for `E-ST-3` (`faint` against `stillFaint` 1, 64 floor-on seeds x 200000, written before the run): no keep-rule guard reads `WORSE`, the `present` guard among them; `eval.ambush_kill_share` stays above control with its interval above 0; `eval.chase_catch_share` and `eval.hunter_catches_per_1k` read no worse. With no guard `WORSE`, `faint`'s values become the defaults (T10). Verdict (`E-ST-3`, E304, `evals/decisions/E-ST-3/results.md`): the prediction held. No guard reads `WORSE` (`present` 26 seeds harmed against 22); `eval.ambush_kill_share` rises from 0.000323 to 0.000758 with its interval above 0 but reads `no-difference` under the share bar; `eval.chase_catch_share` rises 6.1% and `eval.hunter_catches_per_1k` 1.5%. `stillFaint` 0.5 is the default.

### Phase 3 - Adopt or delete (built)

**Targets:** eval.chase_catch_share, eval.predators_at_end

The keep rule decides ([principles.md](../principles.md), "A realistic mechanism stays"). An arm with no guard `WORSE` on 64 matched seeds and a ray march inside its margin becomes the default even if neither detector moved; its values become the defaults and the golden cases re-pinned. The rule, its keys and its ledger entry are deleted only when every arm reads `WORSE`, or the ray march is slower than its margin and no scene metric moved. The detectors stay either way.

## Decisions

| Decision                                                                 | Why                                                                                                                                                         | Who                                        |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Measure before building                                                  | If blobs already gain by freezing, the rule is not needed                                                                                                   | Delegated (planning, 2026-11-15)           |
| The existing proximity value is scaled; no input is added                | A new input is a cost that needs a scene metric to move ([principles.md](../principles.md), "More sensors as a substitute for a scene")                     | Delegated (planning, 2026-11-15)           |
| It is built before cover                                                 | With no cover in the world, stillness is judged alone; cover's own keep rule later reads against a world with stillness in it (habitat-cover.md is unbuilt) | User (2026-12-01)                          |
| The factor lives in JS only                                              | The kernel returns each ray's hit distance and key; `writeRay` writes the proximity the brain pools, so no kernel change is needed                          | Planner (2026-12-01)                       |
| `stillFaint` 1 is the off state; there is no boolean switch              | A neutral value of a numeric key, as for the innate priors; nothing is listed in the flag ledger                                                            | Planner (2026-12-01)                       |
| The two `eval.first_sight_range` watch metrics are dropped               | `test/sim/still-sight.test.js` pins the faint read on a ray, and the adoption rests on the keep rule, not on a sight-range read                             | Planner (2026-12-01)                       |
| No ambush clip goes with the adoption                                    | The scene reel has no ambush scene, and ambush kills are under 0.001 of caught approaches; `eval.ambush_kill_share` stays the detector                      | Planner (2026-12-01)                       |
| The faint read is the proximity only                                     | The kernel's body lanes (`raySize`, `raySpeed`, `rayClosing`) still report a still body's size and speed; only the strength a ray pools fades               | Planner (2026-12-01)                       |
| A threat episode is a contiguous current ray hit                         | `lastThreat[slot] === world.tick` marks a current hit; `INTENT_WINDOW` carries stale sightings and blurs the episode boundary                               | Delegated (planning, 2026-11-17)           |
| Survival ends at ray loss or death; open episodes at run end are omitted | This resolves outcomes without extending the run or counting unfinished episodes as survivors                                                               | Delegated (planning, 2026-11-17)           |
| Register detector names before committing their literal uses             | The tier-1 convention hook rejects unregistered `eval.*` names, so T2b registry coverage must commit before the T2a detector code                           | Delegated (implementation, 2026-11-17)     |
| Ambush stillness is latched before the approach-opening tick             | The rule requires 60 consecutive still ticks before opening; the opening tick's speed cannot complete or break that prior run                               | Delegated (conformance review, 2026-11-17) |

## Delivery requirements

| Concern                 | Requirement                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Architecture            | Phase 1: `js/evo/scene-stillness.js` and its registry entries. Phase 2: a pure `stillFactor` in `js/sim/still-sight.js`, applied by `agentProximity` in `writeRay` (`js/sim/ray-march.js`); the sense kernel is unchanged                                                                                                                                                                                |
| Unit tests              | `test/evo/scene-stillness.test.js` (a prey that stops under threat reads a positive freeze share; a hunter that waits then strikes reads an ambush kill). Phase 2: `test/sim/still-sight.test.js` (the factor's corners and bounds; a still body at range reads fainter than a moving one on the generic value and its class channel; a near still body and every body at `stillFaint` 1 read unchanged) |
| Headless e2e            | Phase 1: golden hashes unchanged. Phase 2: unchanged with `stillFaint` 1; `npm run replay -- --seed 1 --ticks 6000 --check-invariants` runs clean at the adopted default (0 `InvariantViolated`). Phase 3: the golden hashes re-pinned, reproduced in Chromium by `npm run browser:hash`                                                                                                                 |
| Performance budget      | Phase 1 is observer-only, with no per-tick allocation or sim-step cost; its scan is included in detector-baseline T4's wave price. Phase 2 adds one branch per agent hit when off and a square root when on, priced with `flock /tmp/claude-1000/cpu.lock node scripts/bench-compare.mjs --base origin/main --head-config <on.json>`                                                                     |
| Evolution metrics       | Phase 2 Done row; Phase 1 reads the shared detector-baseline top-up after its prediction is recorded; Phase 2 screen and keep-rule records go in `evals/experiments.json`                                                                                                                                                                                                                                |
| Determinism             | No RNG stream; the factor is a pure function of speed and proximity                                                                                                                                                                                                                                                                                                                                      |
| Config and persistence  | Phase 2: `stillSpeed` (0.1), `stillFaint` (1, off), `stillNear` (0.6), each a number. The keys change `rulesHash`, so the unreleased newest season's `rulesHash` moves in place in a breaking commit; no layout change                                                                                                                                                                                   |
| Logging and diagnostics | No new sim event: the factor is a pure function on every ray hit, with no decision point or failure path, and a config value is read from the run's `RunStarted` record. Replay: `npm run replay -- --seed <n> --ticks 20000 --config <on.json> --level debug --check-invariants`                                                                                                                        |
| Browser compatibility   | Phase 1 has no browser path. Phase 2 changes the proximity `writeRay` writes in JS; rendering keeps the existing body draw and needs no new asset or renderer path                                                                                                                                                                                                                                       |
| Docs                    | [metrics.md](metrics.md) regenerated; the [principles.md](../principles.md) scene table gains the detectors under **Same spec, different custom**, **A real chase**, **Refuge** and **Call, or don't**; one [sim-notes.md](sim-notes.md) entry per run (2026-12-01, E303 and E304)                                                                                                                       |
| Verification            | `scripts/check.sh` green per chunk PR; the baseline and the keep-rule reports committed under `evals/decisions/`                                                                                                                                                                                                                                                                                         |

## Task breakdown

### Phase 1 - Detectors and baseline (built)

| #   | Task                                                                                                                                                                        | Nature       | Depends on |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------- |
| T1  | Audit the stillness bar, current threat signal and approach-opening path; record detector definitions and observer-only cost in [sim-notes.md](sim-notes.md) (built)        | [judgement]  | -          |
| T2a | Add `js/evo/scene-stillness.js` and observer wiring for the three Phase 1 detectors, with focused arithmetic tests (built)                                                  | [judgement]  | T1         |
| T2b | Add registry/source coverage, update the principles detector table and regenerate [metrics.md](metrics.md) (built)                                                          | [mechanical] | T2a        |
| T3  | Read the metrics in the shared detector-baseline top-up; record the prediction first in `evals/experiments.json`, then the Phase 2 verdict (built - E210, Phase 2 gate met) | [mechanical] | T2b        |
| T4  | Conformance review of the Phase 1 implementation by a fresh agent; confirm episode and survival definitions (built)                                                         | [judgement]  | T1, T2b    |

### Phase 2 - A still body is fainter (built)

| #   | Task                                                                                                                                                                                                                                                                                                                                                                                                               | Nature       | Depends on      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ | --------------- |
| T5  | (built: 2026-12-01) Add `js/sim/still-sight.js`, the keys and the factor in `js/sim/ray-march.js`, with the tests and the off-path checks                                                                                                                                                                                                                                                                          | [judgement]  | T3, T4          |
| T6  | (built: 2026-12-01, no kernel change: the factor is applied where `writeRay` writes proximity; `bench-compare` with `faint` against `origin/main`: `bench.step_ms@500` +1.3%, `bench.phase_ms.sense@500` +6.7%, inside the 15% limit, `evals/decisions/E-ST-2/bench-compare-faint.txt`) Price the factor on and off with `bench-compare`                                                                           | [judgement]  | T5              |
| T7a | (built: 2026-12-01) Write `evals/screens/stillness.grid.json`                                                                                                                                                                                                                                                                                                                                                      | [judgement]  | T5              |
| T7b | (dropped: see Decisions) Add the two `eval.first_sight_range` metrics                                                                                                                                                                                                                                                                                                                                              | [judgement]  | T5              |
| T8  | (built: 2026-12-01, E303 and E304) Run the screen (`E-ST-2`, 16 seeds) and the keep-rule pass of the best arm (`E-ST-3`, 64 matched seeds); with the factor on, re-run the gate validity check and the reference drill tables of [training-stages.md](training-stages.md), whose stagings hold still bodies at range (the `test/evo/gate-validity*.slow.test.js` files pass at `stillFaint` 0.5 in the full suite) | [mechanical] | T6, T7a         |
| T9  | (built: 2026-12-01) Conformance review of Phase 2 by a fresh agent, in parallel with `scripts/check.sh`                                                                                                                                                                                                                                                                                                            | [judgement]  | T5, T6, T7a, T8 |

### Phase 3 - Adopt or delete (built)

| #   | Task                                                                                                                                                                                                                                                     | Nature      | Depends on |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------- |
| T10 | (built: 2026-12-01: `faint` adopted, `stillFaint` 0.5) Verdict by the keep rule: adopt the best harmless arm's values as the defaults with the golden re-pin; delete the rule, its keys and its ledger entry only on `WORSE` or an unpaid ray-march cost | [judgement] | T9         |
| T11 | (built: 2026-12-01) Conformance review of Phase 3 by a fresh agent, in parallel with `scripts/check.sh`; move the Status line                                                                                                                            | [judgement] | T10        |

## Verification

1. `scripts/check.sh --fix --docs` for this doc; `scripts/check.sh` green on each chunk PR.
2. Phase 1: an eval report carries the three stillness metrics, and the sim-notes entry states the Phase 2 verdict.
3. Phase 2: the golden hashes are unchanged with `stillFaint` 1; the screen table and the keep-rule output are in the PR.
4. Phase 3: `npm run browser:hash` matches the re-pinned goldens, or the rule's files are gone.
