# E-SM-4 - the learn probe on the live instinct prior (senses-and-motor Phase 4, T13)

**Prediction (recorded before the run).** E-SM-3 drew its start population with bare `randomWeights`; the live world draws
`randomWeights` then `applyInstinct`. With the instinct prior in the start population: `prey-ahead`, `prey-crossing` and
`prey-weak` are each reached (best-of-generation 0.9) by 5 or more of 8 populations inside 200 generations (the prey
reflex, thrust and turn towards prey plus a bite at twice the weight, is the first step of the chase); `prey-mid` by 3
or more; `pack-converge` by 2 to 5; `kin-spared` by 0 to 2 (a kin pull floor can pull the subject into its sibling's
jaws). `food-ahead` stays 8 of 8 (the control). The instinct bar alone (no selection) wins `prey-ahead` on 0.10 to 0.60
of trials where the random bar reads 0.00. Falsified when `prey-ahead` is reached by 2 or fewer populations: then the
fault is not the prior and E-SM-3's reading (no gradient to a kill) stands.

**Runs.** Commit `c5068452` (the learn probe and the live draw share `drawInstinctGenome`), config hash from the defaults
(no `--config`), 2026-11-29. `npm run probe:learn -- --lessons food-ahead,prey-ahead,prey-crossing,prey-weak,prey-mid,pack-converge,kin-spared --workers 12 --out evals/decisions/E-SM-4/learn.txt`
(7 drills, 8 populations x 64 brains x 200 generations, 4 trials; about 30 minutes), then
`node scripts/lesson-table.mjs --trials 64 --learn evals/decisions/E-SM-4/learn.txt --out evals/decisions/E-SM-4/lesson-table.txt`
(seed 1). The other seven drills were not re-run (the food and close lessons were reached in E-SM-3 already; their
lesson-table `instinct` column is in `lesson-table.txt`).

## Result

| lesson        | E-SM-3 reached (best, populations at 0.9) | E-SM-4 reached (best, populations at 0.9) | reader | random | instinct bar |
| ------------- | ----------------------------------------- | ----------------------------------------- | ------ | ------ | ------------ |
| food-ahead    | 1.00, 8 of 8 (gen 1)                      | 1.00, 8 of 8 (gen 1)                      | 1.00   | 0.08   | 0.29         |
| prey-ahead    | 0.00, 0 of 8                              | 0.97, 7 of 8 (gen 22)                     | 0.80   | 0.00   | 0.00         |
| prey-crossing | 0.00, 0 of 8                              | 0.97, 5 of 8 (gen 30)                     | 0.95   | 0.00   | 0.00         |
| prey-weak     | 0.00, 0 of 8                              | 1.00, 8 of 8 (gen 17)                     | 0.83   | 0.00   | 0.00         |
| prey-mid      | 0.50, 1 of 8 (gen 142)                    | 1.00, 7 of 8 (gen 19)                     | 0.80   | 0.00   | 0.00         |
| pack-converge | 0.00, 0 of 8                              | 1.00, 7 of 8 (gen 8)                      | 0.97   | 0.00   | 0.02         |
| kin-spared    | 0.00, 0 of 8                              | 0.00, 0 of 8                              | 0.00   | 0.00   | 0.00         |

## Did the prediction hold

1. **`prey-ahead`, `prey-crossing`, `prey-weak` each reached by 5 or more of 8: held** (7, 5 and 8). **`prey-mid` by 3 or
   more: held** (7). **`food-ahead` stays 8 of 8: held.**
2. **`pack-converge` by 2 to 5: falsified high** (7 of 8, median generation 8). **`kin-spared` by 0 to 2: held** (0 of 8).
3. **The instinct bar alone wins `prey-ahead` on 0.10 to 0.60: falsified.** It scores 0.00 on every kill drill (`pack-converge`
   0.02): the prior closes on prey and sets the bite weight, but a prior-only brain does not win a kill. A population
   starting from it reaches the kill inside 8 to 30 generations, so the prior sits a few mutations from a kill, which a bare
   random brain (E-SM-3) did not.
4. The falsifier (`prey-ahead` reached by 2 or fewer) did not occur.

## Reading

E-SM-3's "selection has no gradient to a kill" was an artefact of the start population: the probe drew brains no live
hunter is born with. On the live prior the five kill drills a reader wins are reached by 5 to 8 of 8 populations in under 35
generations. `kin-spared` stays unreached; its reader scores 0.00 by design and the kin pull floor of the prior may
pull the hunter at its sibling, so that drill needs its own reading (it is not a gradient finding). The lesson table's
champion column is still empty (no `pooled-v6` champion on disk).

## Outcome to task

See Phase 4 of [senses-and-motor.md](../../../docs/designs/senses-and-motor.md), records `E-SM-4a` and `E-SM-4b`.
