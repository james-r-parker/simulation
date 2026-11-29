# E-SM-3 - the lesson table on the live defaults (senses-and-motor Phase 3, T11)

**Prediction (recorded in the doc before the run).** `food-ahead` is reached on 8 of 8 populations inside 50 generations;
`prey-ahead` is reached on under half; the oracle wins `prey-ahead` on over 0.8 of trials, so the gap to the reference's
0.31 lies in the senses or the reference, not the body.

**Runs.** Commit `418115f7` plus `add4571c` (the lesson-table script; no sim or evo file changed), config hash
`88e1498c0c3acbc6` (the defaults, no `--config`), 2026-11-28.

| Bar                    | Command                                                                                                                                             | Duration                    |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Reached (learn probe)  | `npm run probe:learn -- --workers 12 --out evals/decisions/E-SM-3/learn.txt` (all 14 drills, 8 populations x 64 brains x 200 generations, 4 trials) | 60 min (19:00 to 20:00 UTC) |
| Oracle, reader, random | `node scripts/lesson-table.mjs --trials 64 --learn evals/decisions/E-SM-3/learn.txt --out evals/decisions/E-SM-3/lesson-table.txt` (seed 1)         | under 2 min                 |
| Reflex cases           | `npm run reflex -- --policy map-elites-v6 --count 8 --workers 12 --json --out evals/decisions/E-SM-3/reflex.json`, then `reflex-summary.txt`        | about 2 min                 |

The learn probe ran every drill (the 14 of `DRILLS`; the doc names seven, the social and staged ones were added since).

**The champion bar is empty.** Every champion file in `.sim/champions` and `evals/decisions/E187`, `E188` is layout
`pooled-v5`; `npm run drill` and `npm run reflex` refuse them (`expected pooled-v6, got pooled-v5`). Nothing was trained
here, so the champion column is `-` until a trainer export on `pooled-v6` exists. The reflex table's "elites" are the top 8
of a 20000-tick live world, mostly defenders, so only the defender cases have any.

## Result

| lesson         | oracle      | reader      | random      | reached (best, populations at 0.9) |
| -------------- | ----------- | ----------- | ----------- | ---------------------------------- |
| food-ahead     | 1.00 [0.94] | 1.00 [0.94] | 0.08 [0.05] | 1.00, 8 of 8 (median gen 1)        |
| food-behind    | 1.00 [0.94] | 1.00 [0.94] | 0.00 [0.00] | 1.00, 8 of 8 (gen 1)               |
| two-foods      | 0.94 [0.85] | 0.69 [0.57] | 0.04 [0.02] | 1.00, 8 of 8 (gen 1.5)             |
| prey-ahead     | 0.34 [0.24] | 0.80 [0.68] | 0.00 [0.00] | 0.00, 0 of 8                       |
| prey-too-big   | 1.00 [0.94] | 1.00 [0.94] | 1.00 [0.99] | 1.00, 8 of 8 (gen 1)               |
| hunter-closing | 0.78 [0.67] | 0.53 [0.41] | 0.01 [0.00] | 1.00, 6 of 8 (gen 6.5)             |
| rock-refuge    | 0.00 [0.00] | 0.00 [0.00] | 0.00 [0.00] | 0.88, 5 of 8 (gen 95)              |
| prey-crossing  | 0.52 [0.40] | 0.95 [0.87] | 0.00 [0.00] | 0.00, 0 of 8                       |
| hunter-flank   | 0.75 [0.63] | 0.55 [0.43] | 0.00 [0.00] | 1.00, 7 of 8 (gen 8)               |
| kin-spared     | 0.33 [0.23] | 0.00 [0.00] | 0.00 [0.00] | 0.00, 0 of 8                       |
| pack-converge  | 0.69 [0.57] | 0.97 [0.89] | 0.00 [0.00] | 0.00, 0 of 8                       |
| prey-adrift    | 1.00 [0.94] | 0.70 [0.58] | 0.00 [0.00] | 1.00, 8 of 8 (gen 16.5)            |
| prey-weak      | 0.80 [0.68] | 0.83 [0.72] | 0.00 [0.00] | 0.00, 0 of 8                       |
| prey-mid       | 0.63 [0.50] | 0.80 [0.68] | 0.00 [0.00] | 0.50, 1 of 8 (gen 142)             |

64 trials per cell, seed 1; `[x]` is the Wilson low bound; random is 4 brains pooled. The `memoryless` reference wins
`prey-ahead` 0.22 on these 64 trials (0.31 in the E185 era run), `food-ahead` 0.94. The reflex cases (`reflex-summary.txt`)
all carry a valid bar (random at most 0.05, constant at most 0.19, reference 1.00); no live elite has been scored on the
non-defender cases.

## Did the prediction hold

1. **`food-ahead` reached on 8 of 8 within 50 generations: held** (8 of 8, median generation 1: a random brain's
   mutants find it at once).
2. **`prey-ahead` reached on under half: held, and starker than expected**: 0 of 8, best 0.00. The oracle and the reader
   both win it and no population leaves 0.
3. **The oracle wins `prey-ahead` on over 0.8: falsified.** The oracle wins 0.34 (low bound 0.24) and the input-only
   reader 0.80. The oracle is a lower bound on the body here (it loses to a reader), so "oracle low" cannot be read on the
   prey drills; the reader's 0.80 says the senses and the body allow the lesson. The conclusion drawn in the prediction
   ("the gap to the reference's 0.31 lies in the senses or the reference") half holds: it lies in the `memoryless`
   reference, which wins 0.22 to 0.31 where an input reader wins 0.80, not in the senses.

## Reading

- The lessons that need a _kill_ (`prey-ahead`, `prey-crossing`, `prey-weak`, `pack-converge`, and `prey-mid` once) are the
  ones no population reaches, and they are the ones whose random baseline is exactly 0.00. The reader wins them at 0.80 to
  0.97: reference minus reached is 0.80 to 0.97, the "too hard to train" gap, not "too simple". The lessons that need only
  a close (`hunter-closing`, `hunter-flank`), a meal (food) or a retreat (`prey-adrift`) are reached in under 20
  generations. A win that is all or nothing and that no random brain ever scores leaves selection nothing to climb; this is
  the same finding as "trained predators learn to close and do not learn to kill" ([training.md](../../../docs/designs/training.md)).
- `rock-refuge` is reached by 5 of 8 populations although the oracle and reader score 0.00 (E-SM-1's reading holds: the
  scripted hunter reaches an agent settled inside the ring, so the scripts cannot win but a brain does by another route).
  That is a finding about the scripts, not the body.
- `kin-spared` is unreached and its reader scores 0.00: the reader does not spare kin by design (`kin-sparing` is a
  separate reference), so the drill's bar is the oracle's 0.33. `prey-too-big` is won by random brains (1.00: not biting is
  the win), so its edge is nil.
- Oracle against reader is not "oracle high" anywhere on the hunt drills (the oracle is below the reader on
  `prey-ahead`, `prey-crossing`, `pack-converge`, `prey-mid`): oracles for the hunt drills are not trustworthy upper bounds
  yet. This is the T8 reading the doc already carried.

## Outcome to task

| Step              | Record                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0 Detector        | Oracles, reader and the learn probe each have tests and a slow test (T8, T9); the drill and reflex bars are valid on every case (`reflex-summary.txt`). Fault: the `prey-*` oracles lose to the reader, so they are not upper bounds; a better oracle is a row.                                                                                                                                                                        |
| 1 Observation     | Seed 1, 64 trials per cell, 8 populations x 200 generations, live defaults: `prey-ahead` oracle 0.34, reader 0.80, random 0.00, reached 0.00 on 0 of 8; likewise `prey-crossing`, `prey-weak`, `pack-converge`, `kin-spared`; `prey-mid` 0.50 on 1 of 8. Food, `hunter-closing`, `hunter-flank`, `prey-adrift` reached on 6 to 8 of 8.                                                                                                 |
| 2 Theory          | A kill lesson has no gradient for random brains: a brain that has not yet bitten a moving prey scores 0.00, so a selection on win share alone drifts. Falsifiable by a fixture that scores a partial step of the chase (closing then a bite attempt) and shows the same populations climbing to 0.9. How nature meets it: a predator's juvenile play and a mother's carcass-feeding give a graded path to the kill before any kill.    |
| 3 Principle check | The refusal line is detector-not-reward: the partial step may be added to the learn probe (a detector) and never to fitness, merit or rank; a graded stage is a change to the world a run happens in, which is allowed. No input is added; no scripted mode. Not refused; the probe may read a graded win, selection may not pay for it.                                                                                               |
| 4 Prediction      | Held in two of three clauses (above). Next detector: the learn probe on a graded win for `prey-ahead` (the chase-then-bite stages) with 8 populations; reached on over half of populations within 200 generations would say the lesson is trainable once it has a gradient.                                                                                                                                                            |
| 5 Task rows       | Handed, not built here: (a) a better `prey-ahead` oracle and a graded win in the learn probe [judgement] (a Phase 4 row once T13 names it); (b) the reference minus reached gap on the kill drills goes to [brain-capacity-and-memory.md](../../../docs/designs/brain-capacity-and-memory.md) and [training-stages.md](../../../docs/designs/training-stages.md) as the lesson table's reading (a gradient stage, not a bigger brain). |

**Correction (2026-11-29).** The learn probe's start population was drawn with bare `randomWeights`, without the
`applyInstinct` prior every live newborn carries (`randomGenome` in `js/evo/instinct.js`). The "no gradient to a kill"
reading above is therefore a reading of brains no live hunter is born with; the probe is re-run on the live prior in
[E-SM-4](../E-SM-4/results.md), which supersedes the learn column and the "Reading" bullet on the kill drills. The oracle,
reader and random columns are unchanged.
