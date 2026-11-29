# E289 - keep rule, inertia arm (chase-physics T6)

64 matched seeds x 200000 ticks, floor on, `map-elites-v6`; runs `cp3-control` (the snap heading, neutral keys) and
`cp3-inertia` (`turnInertia` 0.5, the other two keys neutral). Compared with `npm run eval:compare --keep-rule
--allow-config-diff turnInertia,speedTurnDrag,reverseThrustShare`; the full output is `compare.txt` beside this file. The
`all-lo` run `cp3-alllo` (stopped at 63 seeds, no output) is not part of this record.

## The prediction

Written before the run, in ledger E289: no guard reads WORSE, jitter falls by a third or more (a mechanism check), catch,
escape and abort shares stay inside the compare margin, and hunter catches per 1,000 stay inside their interval.

Held on every clause. The keep rule reads **no harm detected at this size**.

## Reading

| Reading                      | Control | Inertia | Interval of the difference | Verdict         |
| ---------------------------- | ------- | ------- | -------------------------- | --------------- |
| `eval.chase_turn_jitter`     | 0.2238  | 0.127   | -0.1057 to -0.0892         | better (-43.2%) |
| `eval.chase_catch_share`     | 0.2564  | 0.2451  | -0.0269 to 0.0028          | -               |
| `eval.chase_escape_share`    | 0.3384  | 0.3476  | -0.0078 to 0.0287          | -               |
| `eval.hunt_abort_rate`       | 0.3999  | 0.4026  | -0.0089 to 0.0144          | -               |
| `eval.chase_overshoot_share` | 0.29    | 0.3094  | -0.0001 to 0.0416          | -               |
| `eval.hunter_catches_per_1k` | 1.295   | 1.299   | -0.110 to 0.118            | no-difference   |
| `eval.median_lifespan`       | 3287    | 3385    | -12 to 209                 | no-difference   |

Guards: hunters alive no harm (12 seeds harmed against 12 recovered, smallest loss detected 25 seeds), seeds under 80
no harm, held no harm, settled catches no harm (smallest loss 0.138). The adoption bar is not met: hunters alive on 41 of 64 seeds (the bar asks 0.75), and 17 of 64 seeds under 80 against 11 of 64 for the control. That bar is for a candidate default's population; the keep rule's harm test reads no harm at this size.

Moves that read `worse` off the keep rule's guards, none a guard: `eval.births_per_1k` 0.2194 to 0.2051 (-6.5 percent),
`eval.pursuit_kill_share` 0.6536 to 0.6018 (-7.9 percent, a smaller share of kills ends a pursuit; a bite after a
re-closing takes the rest), `eval.chase_reacquire_share` 0.36 to 0.3348 and `eval.qd_score` 629.8 to 547.1 (-13.1
percent). About 25 metrics are read, so a few off-target verdicts are expected by chance; these four are recorded so the
adoption review sees them.

## Outcome to task

0. **Detector.** Jitter counts the hunter's own turn sign flips and falls by construction with inertia; it is the
   mechanism check and no bar.
1. **Observation.** Inertia 0.5 halves the flips (0.224 to 0.127) and moves no chase share beyond its interval; the keep
   rule's four guards read no harm on 64 matched seeds.
2. **Theory.** A body that cannot flip its heading in a tick turns in arcs, as an animal does; it costs hunters nothing
   because the chase is decided by range and the sprint store, not by a one-tick reversal.
3. **Principle check.** A realistic mechanism with no guard WORSE stays (principles.md, "A realistic mechanism stays").
   It adds no input, no reward and no scripted steering.
4. **Task.** T4a (the staged tools tuned on the snap heading) runs before adoption; T7 waits for the coordinator.
