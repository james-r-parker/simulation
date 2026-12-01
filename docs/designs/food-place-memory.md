# Food-place memory

**Status:** Proposed - Phase 1 (the patch-return detector and its reading) first; Phase 2 (the input) is built only if returns read weak.
**Validated:** 4d693333 (2026-12-01)
**Scheduled by:** [fair-chase.md](fair-chase.md) step 10 - senses-and-motor.md row R8; after scent-trails.md, whose layout change it can share
**Depends on:** [senses-and-motor.md](senses-and-motor.md)

A blob forgets a patch the moment it leaves it. A prey that flees a hunter (the last-seen-threat unit of senses-and-motor.md R7 keeps it fleeing) has no way back to the food it left; it finds food again only by meeting it in its rays. The biology is an ant's homing vector, kept by path integration, and a grazer's return to a pasture it was driven from.

This doc gives every body that eats a plant a fading memory of where it last fed: a bearing to that spot in its own frame and a freshness that decays with time. The memory is a sense, as `refuge.bearing_sin` is for the nearest refuge ring; what the brain does with it is evolved.

Scenes served: **Leave a dying patch** (memory can outlast the last bite) and **Place is part of the animal** ([principles.md](../principles.md)). Selection rule: senses stay local; the input reads only the body's own past.

## Phases

### Phase 1 - The patch-return detector

**Targets:** none - a new detector and its reading at the defaults; nothing in the world changes.

`eval.patch_return_share` (higher) reads, from `BURN_IN_TICKS` on, the agents that left a patch that still had food:

- A **fed sample** is a 100-tick sample (`samplePatches`) that finds an agent inside a patch (`patchAt`) with `world.ateTimer` under 100 (a meal since the last sample) while the patch stock is at or above `DEPLETED_SHARE` of `foodPatchCapacity`.
- A **departure** is a fed sample whose agent is outside that patch `PATCH_STAY_TICKS` later.
- A **return** is a departure whose agent is inside the same patch (same index and `world.patchSerial`) at any sample within `PATCH_RETURN_TICKS` (new, 1500, exported from `js/evo/scene-patch.js`) of leaving.
- The metric is returns over departures; an agent that dies or is replaced before the window ends is left out. It is `null` with no departure.

The metric lives beside the patch scene in `js/evo/scene-patch.js` (`samplePatches`, `patchMetrics`). The scene gains a second pending record per slot, typed arrays `retPatch`, `retSerial` and `retSince` sized at creation; the existing `eval.patch_stay_depleted` and `eval.patch_leave_depleted` do not change. It allocates nothing after creation.

Two calibration bars come from a new staged probe, `scripts/patch-return-probe.mjs`: a forager is staged in a patch with stock above half, a scripted threat drives it 400 px out, and the threat leaves. The probe runs 64 starts with each controller:

| Bar  | Controller                                                        | Reads                         |
| ---- | ----------------------------------------------------------------- | ----------------------------- |
| Low  | The instinct forager of the defaults (`drawInstinctGenome`)       | Returns with no memory        |
| High | A scripted homer that steers to the patch centre after the threat | Returns with a perfect memory |

The probe reads each bar as the share of its starts that are back inside the patch within `PATCH_RETURN_TICKS`, the quantity the detector counts in the world.

- **Weak:** the defaults' `eval.patch_return_share` on 32 floor-on seeds x 200000 is under `(low + high) / 2`. Phase 2 is built.
- **Strong:** it is at or above `(low + high) / 2`. This doc stops at Phase 1 and its status line says so.
- **Undecided:** `high - low` is under 0.2. The probe is redesigned before any verdict.

### Phase 2 - The food-place input

**Targets:** eval.food_energy_per_1k, eval.patch_leave_depleted

Each agent holds three new per-slot values, written in the plant branch of `consumeFood` (`js/sim/feeding.js`, beside `eatFromPatch`) for any body. The spot is the eaten item, not the patch centre. The arrays are declared with the other per-agent arrays in `js/sim/world.js`, hashed by `js/sim/world-hash.js`, and copied with the world state wherever the per-agent arrays are:

| World array     | Type         | Written                                           |
| --------------- | ------------ | ------------------------------------------------- |
| `foodPlaceX`    | Float32Array | The eaten item's `foodX`                          |
| `foodPlaceY`    | Float32Array | The eaten item's `foodY`                          |
| `foodPlaceTick` | Float64Array | `world.tick` at the meal; -1 at spawn (no memory) |

A newborn starts with no memory (`foodPlaceTick` -1, set in `spawnAgent`); nothing is inherited.

Three body inputs follow `refuge.near` in `BRAIN_IO.body`, written by `writeFoodPlaceInputs` in a new `js/sim/food-place-sense.js`, called from `writeBodyInputs` beside `writeRefugeInputs`:

| Input                    | Value                                                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `food_place.bearing_sin` | The sine of the bearing to (`foodPlaceX`, `foodPlaceY`) in the agent's frame, as `writeRefugeInputs` computes it; 0 with no memory or at the spot |
| `food_place.bearing_cos` | Its cosine; 0 with no memory or at the spot                                                                                                       |
| `food_place.fresh`       | `0.5 ^ (age / h)` with `age = world.tick - foodPlaceTick` and `h` the agent's `foodPlaceHalfLife` lane; 0 with no memory or `h` 0                 |

`foodPlaceHalfLife` (new, num [0, 20000], in `js/sim/config-rules.js` and `js/sim/config-defaults.js`) at 0 is the off state: all three inputs read 0. Writing them is the same few operations per agent per tick as the refuge inputs, and allocates nothing.

The half-life is heritable. It is a lane of the lane catalogue (`js/sim/body-lanes.js`) whose base is `foodPlaceHalfLife`, shifted at birth by a new trait of the trait registry (`js/sim/body-traits.js`, "Adding a trait" in [commands.md](../commands.md)):

| Field   | Value                                                                                                                    |
| ------- | ------------------------------------------------------------------------------------------------------------------------ |
| Name    | `foodMemory`, gene slot 18 (`TRAIT_INDEX.FOOD_MEMORY`, the first spare slot)                                             |
| Kind    | `ratio`: the lane is `foodPlaceHalfLife x r`, `r = 1 + span x tanh(g)`                                                   |
| Span    | 0.5 (`MAX_TRAIT_SPAN`) in the forager, reproducer, scout and defender menus; 0 in the predator's, which eats no plants   |
| Cost    | `passiveLoss x r^foodMemoryBurn` (new key `foodMemoryBurn`, num [0, 4], default 0.5): a longer memory burns more at rest |
| Inherit | `either`, `sigmaScale` 1, as the other ratio traits                                                                      |

A newborn's gene is drawn as every trait gene is; a child inherits it whole from one parent and it mutates at `traitMutationSigma`.

The layout moves to `pooled-v7` (`BRAIN_LAYOUT_NAME`): `inputCount` three higher, derived by `brainLayout`, and the body block three longer. Every item of "What a layout change touches" in [body-genes.md](body-genes.md) is in one task: the layout symbols and their readers, the labels, the reflex tables, the refusal of `pooled-v6` files (logged by the existing `GenomeRejected`), `wasm/src/brain.rs` and the rebuilt artefacts, the recorded brain-reference fixture, the sensory schema, the pinned numbers, and a breaking commit with the next `library/seasons.json` entry. The goldens are re-pinned in their own commit.

### Phase 3 - Whether brains use it

**Targets:** eval.food_energy_per_1k, eval.patch_leave_depleted

On 64 matched floor-on seeds x 200000, `foodPlaceHalfLife` at its default against 0 on one sha (the same layout and sim, the inputs read or held at 0):

| Reading                    | Kept when                                              |
| -------------------------- | ------------------------------------------------------ |
| `eval:compare --keep-rule` | No guard reads `WORSE`, the `present` guard among them |
| `eval.patch_return_share`  | `better`                                               |
| `npm run audit:signals`    | Each of the three inputs reads `alive`                 |

Kept: the key stays and its switch is deleted once the bundle has been read once with it off (principles.md, the keep rule). Not kept: the three inputs, the arrays and the key are deleted as their own layout version.

## Delivery requirements

| Concern                 | Delivered                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Architecture            | Phase 1: `js/evo/scene-patch.js` gains the fed sample, departures, returns and `PATCH_RETURN_TICKS`. The metric registry gains `eval.patch_return_share`. `scripts/patch-return-probe.mjs` is new. Phase 2: `js/sim/food-place-sense.js` (`writeFoodPlaceInputs`) is new. `js/sim/world.js` gains the three arrays. `consumeFood` writes them and `spawnAgent` resets them. `js/sim/body-lanes.js` gains the `foodPlaceHalfLife` lane and `js/sim/body-traits.js` the `foodMemory` trait. The layout is `pooled-v7`                                                                                                                            |
| Unit tests              | `test/evo/scene-patch.test.js` pins a fed sample, a departure, a return in the window, one after it, a replaced slot left out, a depleted patch not counted, and null with no departure. `test/sim/food-place-sense.test.js` pins the bearing on each side against `writeRefugeInputs`'s frame, fresh at 0, at one half-life and with no memory, 0 at `foodPlaceHalfLife` 0, a meat meal not recorded, a newborn with no memory, and the half-life read from the agent's lane. `test/sim/body-traits.contract.test.js` pins the `foodMemory` entry, its span per spec and its `foodMemoryBurn` cost. The layout tests are body-genes.md's list |
| Headless e2e            | Phase 1: none (a detector; the world hash does not move). Phase 2: the default goldens (`test/sim/golden.json`) and the carcass, trainer-throughput and season pins re-pinned in their own commit, `npm run browser:hash` reproducing the golden hashes in Chromium                                                                                                                                                                                                                                                                                                                                                                            |
| Performance budget      | Phase 1: no sim step cost (the detector runs in the observer); its price is read with the wave's `bench.observe_ms@500` once detector-baseline.md T4 records it. Phase 2: `bench.step_ms@500` and `bench.phase_ms.sense@500` within the 15% `bench-compare` limit against `origin/main`, `scripts/alloc-check.mjs` unchanged                                                                                                                                                                                                                                                                                                                   |
| Evolution metrics       | Phase 1: the reading on 32 floor-on seeds x 200000 and the two probe bars. Phase 3: the keep rule and `eval.patch_return_share` `better` on 64 matched floor-on seeds x 200000                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Determinism             | No RNG stream. The memory is written from the meal and read from the world. The three arrays are in `js/sim/world-hash.js`, so `worldHash` covers them. Everything replays from seed and config                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Config and persistence  | `foodPlaceHalfLife` num [0, 20000], default 2000 ticks, 0 off, and `foodMemoryBurn` num [0, 4], default 0.5 (Phase 2). The `foodMemory` gene takes the spare trait slot 18, so the trait adds no genome length. `pooled-v7` refuses `pooled-v6` genomes, archives and champions. The next `library/seasons.json` entry carries the new `inputCount`                                                                                                                                                                                                                                                                                            |
| Logging and diagnostics | The refusal of a `pooled-v6` genome logs the existing `GenomeRejected` (field, expected, actual). The probe throws naming the start and tick when a staged start cannot be placed. No new sim event: the memory is written on every plant meal and nothing logs per agent per tick. A seed's three inputs are read with `npm run replay -- --seed <n> --ticks <t> --dump <tick>`                                                                                                                                                                                                                                                               |
| Browser compatibility   | N/A - no renderer or UI change; the brain inspector lists the three inputs from `inputLabels`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Docs                    | senses-and-motor.md row R8 points here; the sensory schema in brain-capacity-and-memory.md and headless-sim-core.md; `docs/config-keys.md` regenerated; this doc becomes `Implemented` once Phase 3 reads, or stops at Phase 1                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Verification            | `scripts/check.sh --fix --quick` green per phase; CI's full suite; the browser: the inspector shows the three food-place inputs moving after an agent eats                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

## Task breakdown

### Phase 1 - The patch-return detector

| #   | Task                                                                                                                                                             | Nature      | Depends on |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------- |
| T1  | Add departures and returns to `js/evo/scene-patch.js` and `eval.patch_return_share` to the metric registry, with its arithmetic and source tests                 | [judgement] | -          |
| T2  | Add `scripts/patch-return-probe.mjs`: the staged flight from a patch with the instinct forager and the scripted homer, 64 starts each; the two bars              | [judgement] | T1         |
| T3  | Read `eval.patch_return_share` at the defaults on 32 floor-on seeds x 200000 and the probe bars; record the experiment and the weak, strong or undecided verdict | [judgement] | T1, T2     |
| T4  | Conformance review of Phase 1 by a fresh agent, in parallel with `scripts/check.sh`; move the Status line                                                        | [judgement] | T3         |

### Phase 2 - The food-place input

| #   | Task                                                                                                                                                                                                                                           | Nature       | Depends on |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------- |
| T5  | Only when T3 reads weak: add `foodPlaceHalfLife`, the three world arrays, the write in `consumeFood` and the reset in `spawnAgent`, with tests                                                                                                 | [mechanical] | T4         |
| T5a | Add the `foodMemory` trait: the `foodPlaceHalfLife` lane, the registry entry with its `foodMemoryBurn` cost, the spans in each spec's menu, `TRAIT_INDEX.FOOD_MEMORY`; `test/sim/body-traits.contract.test.js` and `npm run traits -- --write` | [mechanical] | T5         |
| T6  | Move the layout to `pooled-v7` with the three inputs and `writeFoodPlaceInputs`: every item of body-genes.md's "What a layout change touches" except the wasm, a breaking commit with the next season                                          | [judgement]  | T5a, T6a   |
| T6a | The wasm kernel for `pooled-v7`: `Params` in `wasm/src/brain.rs`, the rebuilt artefacts of `scripts/build-wasm.sh` and the re-recorded brain-reference fixture (Opus)                                                                          | [judgement]  | T5         |
| T7  | Re-pin the goldens and pins in their own commit; re-record `bench/baseline.json` on a quiet machine                                                                                                                                            | [mechanical] | T6         |
| T8  | Conformance review of Phase 2 by a fresh agent, in parallel with `scripts/check.sh`; move the Status line                                                                                                                                      | [judgement]  | T7         |

### Phase 3 - Whether brains use it

| #   | Task                                                                                                                                      | Nature       | Depends on |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------- |
| T9  | Run the keep rule and `eval.patch_return_share` on 64 matched floor-on seeds, the defaults against `foodPlaceHalfLife` 0; `audit:signals` | [mechanical] | T8         |
| T10 | Act on the verdict: delete the switch (kept) or the inputs, arrays and key as their own layout version (not kept)                         | [judgement]  | T9         |
| T11 | Conformance review of Phase 3 by a fresh agent, in parallel with `scripts/check.sh`; move the Status line                                 | [judgement]  | T10        |

## Verification

- Each phase: `scripts/check.sh --fix --quick` green and CI green on its PR.
- Phase 1: the experiment record holds the reading, the two bars and the verdict.
- Phase 2: `npm run browser:hash` reproduces the re-pinned golden hashes; in the app, the brain inspector of a forager shows `food_place.fresh` jump to 1 at a plant meal and fall over the half-life, and the bearing turn as the agent walks away.
- Phase 3: the PR body carries the keep-rule output and the seed 1 scene reel before and after.
