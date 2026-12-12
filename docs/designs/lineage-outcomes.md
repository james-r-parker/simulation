# Family survival and habitat recovery

**Status:** Proposed - Track three generations and basin occupancy.
**Validated:** 5146f198 (2026-12-12)
**Scheduled by:** [world-balance.md](world-balance.md) step 1 - After gate 4, before the next balance screen.
**Depends on:** [fair-chase.md](fair-chase.md) gate 4 only, [body-genes.md](body-genes.md) T22c, [natural-selection.md](natural-selection.md) heritage counters

### Phase 1 - Track three generations and basin occupancy

**Targets:** none - offline diagnostic with unchanged world and selection

The offline reader measures selection rules 2 and 4 and the scenes Parent spends and Boom and bust.
Run `node scripts/lineage-outcomes.mjs --seeds 1,2 --ticks 200000 --json out.json` on live defaults.
Emit schema 1, rulesHash, resolved settings, burn-in 10000, per-seed counts, exclusions and medians across readable seeds.
Reject duplicate seeds, nonpositive durations and incompatible rules before pooling.

### Birth cohort

Mirror [noteHeritageBirth](../../js/evo/scene-heritage.js) and
[isEligibleChild](../../js/evo/metrics-lineage.js) in the diagnostic runner only.
Use world-local birth serials with slot-to-serial lookup. Snapshot both parental ids before recycling a slot.
Wrap `policy.childBrain` in the diagnostic runner to read the mother before
[transferEnergy](../../js/sim/energy.js) in [reproduction.js](../../js/sim/reproduction.js).
Delegate once with the original arguments. Join to the birth by child slot and tick. A missing match stays unknown.
Include split and mate births after burn-in. Keep founders and floor entries separate.
Require three maturity intervals remaining at birth for the primary cohort.
Count child maturity by one interval and at least one mature offspring of that child by three intervals.
Count a shared grandchild once per ancestor even through two parents. Retain dead ancestors through the horizon.
Record death before maturity as failure and insufficient follow-up as censored.

Join the T22c trait rows from [body-genes.md](body-genes.md) by seed, checkpoint, birth serial and spec. Reject mismatched rules.
Group by role, source and within-seed maternal pre-transfer energy quartile (equal values share the lower rank).
Report child starting energy, maturity fraction, mature descendant fraction and counts.
Alongside `eval.skill_heritability` show the fraction reaching ten meals. For those pairs compare deliberate meal
shares at the existing heritage checkpoints against a cyclic shift of child ids ordered by birth serial within group.
Report null for fewer than three pairs or constant inputs. A positive difference describes association.
Shared habitat can produce it. No causal genetic claim follows.

### Basin events

Count living agents per basin every 100 ticks using the world wall geometry. Exclude the gap from both counts.
Three occupied samples arm a basin. Three empty samples confirm loss. Three occupied samples confirm return.
Date each transition at its first qualifying sample. Record time to return, first observed returning lineage (lowest genome id on ties) and whether
a floor entrant or immigrant intervened. Return null outside the basins layout. Separate assisted returns. An unfinished loss stays censored. Never infer return from
herd count alone. Compare with `eval.basin_recolonisations` and explain mismatches by event tick.

## Delivery requirements

| Concern                 | Names                                                                                                                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Architecture            | New js/evo/lineage-outcomes.js and js/evo/basin-episodes.js under scripts/lineage-outcomes.mjs. No worker imports.                                                                 |
| Unit tests              | `test/evo/lineage-outcomes.test.js` pins slot reuse, dead parents, split, mate, shared ancestors, ten-meal exclusions and horizon edges.                                           |
| Headless e2e            | Run `scripts/check.sh --only eval-smoke`. Compare seed 1 default replay at 10000 ticks against the parent commit for identical worldHash.                                          |
| Performance budget      | Offline only. No default observer hooks. Compare bench.step_ms@500 and bench.observe_ms@500 with the committed baseline under the existing bench-check limits.                     |
| Evolution metrics       | N/A - observation only. No fitness, archive, training, detector promotion or rulesHash change.                                                                                     |
| Determinism             | No RNG draws. Replay identical ordered inputs for identical rows. Sort output by seed and stable ids.                                                                              |
| Config and persistence  | No rule, flag, save, champion or IndexedDB change. Write versioned JSON outside saved worlds.                                                                                      |
| Logging and diagnostics | CLI stderr emits lineage.invalid at error with seed, tick, serial and reason, then exits nonzero. Replay with `npm run replay -- --seed 1 --ticks 10000` and the recorded fixture. |
| Browser compatibility   | N/A - Node 24 offline analysis only.                                                                                                                                               |
| Docs                    | Update lineage-outcomes.md, world-balance.md and regenerate the design index. Retain the contracts as built.                                                                       |
| Verification            | Run `scripts/check.sh --fix --quick`, the named fixtures and the verification below.                                                                                               |

## Task breakdown

### Phase 1 - Track three generations and basin occupancy

| #   | Task                                                                                                                                                                                | Nature      | Depends on |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------- |
| T1  | Implement serial mapping and the cohort reducer with hand-counted pedigree tests including a dead grandparent.                                                                      | [judgement] | -          |
| T2  | Join trait rows and test missing and conflicting keys. Compute group counts and shifted comparison. Test ties, constant shares, duplicate paths and censored births.                | [judgement] | T1         |
| T3  | Implement the basin state machine. Test a transient empty spell, assisted return and final loss in test/evo/basin-episodes.test.js.                                                 | [judgement] | T2         |
| T4  | Wire CLI and document flags in docs/commands.md. Test bad input and identical seeded reports in test/lineage-outcomes.slow.test.js.                                                 | [judgement] | T3         |
| T5  | Add a naive chronological reference in the slow test and require exact event and denominator agreement on two short worlds.                                                         | [judgement] | T4         |
| T6  | Fresh conformance review of the full diff in parallel with scripts/check.sh. Attach verification evidence, mark Phase 1 built, move Status to Implemented and regenerate the index. | [judgement] | T5         |

## Verification

Run the example twice and byte-compare. Verify a fixture with one mature child and two paths to one mature
grandchild counts one descendant. At 100, 200, 300 occupied then 400 to 600 empty and 700 to 900 occupied,
expect loss at 400 and return at 700. Coordinator records a separate 16-seed descriptive baseline before use.
No default change follows this reading. Behaviour comparisons retain the 64 matched floor-on seed keep rule.
