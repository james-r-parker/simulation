# E291 - keep rule, turnInertia 0.25 (chase-physics T6a)

64 matched seeds x 200000 ticks, floor on, `map-elites-v6`; run `cp4-inertia25` (`turnInertia` 0.25) against the snap-heading
control of E289 (`../E289-chase-kinematics-keep/control.json`, behaviour at 0 unchanged by the key). Compared with
`npm run eval:compare --keep-rule --allow-config-diff turnInertia,speedTurnDrag,reverseThrustShare`; full output in
`compare.txt`.

## The prediction

Written before the run, in ledger E291: no guard reads WORSE, jitter falls by about a fifth, catch, escape and abort shares
stay inside their margins, hunter catches per 1,000 stay inside their interval, and the off-guard worse reads of E289 are
smaller or absent.

Held on every clause but the last: the off-guard reads are the same pattern as E289, not larger. The keep rule reads **no
harm detected at this size**.

## Reading

| Reading                      | Control | 0.25   | Interval of the difference | Verdict         |
| ---------------------------- | ------- | ------ | -------------------------- | --------------- |
| `eval.chase_turn_jitter`     | 0.2238  | 0.1754 | -0.0579 to -0.0406         | better (-21.6%) |
| `eval.chase_catch_share`     | 0.2564  | 0.2429 | -0.0298 to 0.0013          | -               |
| `eval.chase_escape_share`    | 0.3384  | 0.3535 | -0.0027 to 0.0339          | -               |
| `eval.hunt_abort_rate`       | 0.3999  | 0.3987 | -0.0122 to 0.0105          | -               |
| `eval.chase_overshoot_share` | 0.29    | 0.306  | -0.0027 to 0.0361          | -               |
| `eval.hunter_catches_per_1k` | 1.295   | 1.288  | -0.109 to 0.089            | no-difference   |
| `eval.median_lifespan`       | 3287    | 3409   | 24 to 227                  | no-difference   |
| `eval.mean_fitness.scout`    | 1500    | 1575   | 3 to 147                   | better (+5.0%)  |

Guards: hunters alive no harm (12 seeds harmed against 15 recovered, smallest loss detected 29 seeds), seeds under 80 no harm
(7 against 9), held no harm (1 against 5), settled catches no harm (smallest loss 0.111). The adoption bar is not met
(hunters alive on 44 of 64 seeds against 0.75, the control is the same); the keep rule's harm test reads no harm.

Off the guards, as in E289 and no larger: `eval.births_per_1k` -6.0%, `eval.food_energy_per_1k` -5.3%, `eval.qd_score`
-10.4% read worse. Recorded for the adoption review; about 25 metrics are read, so a few off-target verdicts are
expected by chance.

## Outcome to task

1. **Observation.** A quarter of last tick's turn carried cuts the hunter's turn flips by a fifth and moves no chase share
   beyond its interval; the keep rule reads no harm on 64 matched seeds.
2. **Principle check.** A realistic mechanism with no guard WORSE stays (principles.md, "A realistic mechanism stays"); no
   input, reward or scripted steering.
3. **Task.** T7 adopts 0.25. The 0.5 path (group B agreement cells) stays a recorded follow-up.
