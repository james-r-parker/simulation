# E-CP-1 - does the free heading close the chase's fair band? (chase-physics T2, T1a; ledger E287)

Read on the batch at `dd8a8842` (season 12 defaults, `rulesHash` `4110c4d043dd1658`). Three readings, one per clause of
the plan's premise table.

## The prediction

Written in `docs/designs/chase-physics.md` on 2026-11-15, before any run, and left as it was: the oracle evader escapes
on more than 0.8 of trials inside half of view, jitter is above 0.25, and reverse-thrust escapes are under a tenth, so
the reverse lever does not open.

The prediction held on reverse and failed on the other two; read as premise clauses, none is met. No lever opens.

## Why no new 16 x 400000 run

`evals/decisions/E280-escort-distance/defaults-floor-on.json` is 32 seeds x 200000 ticks, floor on, `map-elites-v6`, on
the season 12 defaults. The code changes since (`60961886` to the batch) are `perf(sim)` commits that keep `worldHash`.
The plan's own rule is that runs are 200000 ticks, the length the registry's power was measured at, and a 400000-tick
run is read only beside `eval:power` on a 400000-tick report. 32 seeds is twice the 16 the row asks for. The detector
clause (jitter) and the shares are read there, so the 16 x 400000 run is not needed.

## Observations

Kinematics metrics, 32 seeds x 200000 (`E280-escort-distance/defaults-floor-on.json`), mean over seeds:

| Metric                       | Mean   | Note                                        |
| ---------------------------- | ------ | ------------------------------------------- |
| `eval.chase_turn_jitter`     | 0.2175 | per-seed 0.171 to 0.279; 4 of 32 above 0.25 |
| `eval.chase_overshoot_share` | 0.3069 |                                             |
| `eval.chase_cover_use_share` | 0.0021 | refuge rings only, rarely crossed           |
| `eval.chase_catch_share`     | 0.2430 |                                             |
| `eval.chase_giveup_share`    | 0.4056 |                                             |
| `eval.chase_escape_share`    | 0.3514 |                                             |
| `eval.chase_ticks_p50`       | 47.06  |                                             |

`npm run audit:chase` (defaults, seed default, 4 trials a cell; the oracle pursuer against the oracle evader that breaks
inside 120 px). Body table: every non-predator body cruises 8.0 and sprints 12.0 with a 21.5 px turning circle (32.3 px
at sprint); the predator sprints 14.4 with a 41.8 px circle (75.3 px at sprint). Stopping distance 152 px for all.

Catch share by start distance (mean over the 8 bearings; the evader's escape share is 1 minus this), predator against:

| View share | forager | reproducer | scout | defender | forager, evader never breaks (`--straight`) |
| ---------- | ------- | ---------- | ----- | -------- | ------------------------------------------- |
| 0.2        | 0.56    | 0.50       | 0.56  | 0.22     | 0.72                                        |
| 0.4        | 0.47    | 0.34       | 0.50  | 0.16     | 0.88                                        |
| 0.6        | 0.66    | 0.75       | 0.69  | 0.63     | 0.66                                        |
| 0.8        | 0.63    | 0.63       | 0.63  | 0.63     | 0.63                                        |
| 1.0        | 0.22    | 0.19       | 0.25  | 0.19     | 0.22                                        |

A fair band (catch share 0.2 to 0.8) exists against every body but the predator itself (a predator never catches a
predator: 0 everywhere). Against the forager it spans 0.2 to 1.0 of view. The break matters only inside 0.4 of view
(catch 0.72 to 0.56 and 0.88 to 0.47 against a straight runner, so the break buys +0.16 and +0.41 of escape there). The defender body reads escape 0.78 at 0.2 and 0.84 at 0.4, one clearing 0.8; its band stays fair at 0.2, 0.6 and 0.8; from 0.6 on, breaking or not gives the same catch share,
so the evader's turn inside the hunter is not what decides a chase at range. The grid is decided by bearing: the
evader behind the hunter (-180, -135 and 135 degrees) is not caught from 0.6 on (the view, not the turn).

Prey reverse thrust (scratch reading, not a registered detector; script not committed): 16 seeds x 60000 ticks, live
defaults, floor not forced, the nearest agent within a 60 degree cone ahead of each hunter taken as its prey. 13660
chases of 5 ticks or more were read; 151 (1.1 percent) had that agent on `THRUST` below 0 for more than half the chase.
The chase tally over the same worlds: 3888 caught, 4852 escaped, 6110 gave up (14850). Dividing the 151 by the escaped
chases bounds the share of escapes on reverse thrust at about 3.1 to 3.3 percent (chases counted after tick 20000, 13912 read against the 14850 tallied) (1.4 percent of all not-caught chases), under a
tenth. Over every chase tick the agent was on reverse 6.2 percent (mean of seeds) and a median of 2.7 percent.

## Outcome to task

0. **Detector.** `eval.chase_turn_jitter` counts sign reversals of the hunter's own `turnRate` between consecutive ticks
   inside an open approach (`scene-kinematics.js`), which is what the clause names; its power is in the plan's baseline
   table. The oracle clause is read where the evader is an oracle, which is a bound on what turning can buy, not a
   living prey. The reverse reading is a proxy (the nearest forward agent is not always the prey, a registered detector
   would carry the chase's real prey), so it is a lead; at 1 percent against a tenth it has an order of magnitude of
   room.
1. **Observation.** The three clauses read 0.44 to 0.53 (clause needs above 0.8), 0.2175 (needs above 0.25) and at most
   0.031 (needs above 0.1). The oracle evader that breaks escapes no more than one that runs straight from 0.6 of view on.
2. **Theory.** A cheetah turns tighter at lower speed and a gazelle jinks inside the last metres of a chase, so a
   turning circle that grows with speed is real. In this world the turning circle is not what closes a chase: the
   fair band exists already (the sprint store, the hunter's eyes and the chase's own start distance decide it), the
   hunter's heading flips on 0.22 of ticks inside a chase against a 0.25 bar, and prey seldom backpedals. A fixture
   falsifies it: a Phase 2 arm that widens no band and moves no scene is the cost of a step with nothing to move.
3. **Principle check.**

| Theory                              | Scenes served and rules kept                                                 | Refused when                                                   |
| ----------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Heading inertia, speed-coupled turn | A real chase, Abort; detector not reward, no scripted steering, no new input | Its premise is falsified: nothing for the scene metric to move |
| Asymmetric reverse thrust           | A real chase; same                                                           | Reverse is not used (1 percent of chases)                      |

"A realistic mechanism stays" (principles.md) governs mechanisms that exist; none of these exists, so the cost rule
applies: a slower step needs a scene metric to move, and none is shown to. 4. **Prediction and detector.** None: the lever is closed, so there is no Phase 2 arm to predict for. 5. **Task rows.** T2, T1a and T3 are built. Phase 2 (T4 to T8) is closed by this reading; Phase 3 (terrain drag) waits
for patch-rim cover ([habitat-cover.md](../../../docs/designs/habitat-cover.md) Phase 2) and is not scheduled by this
doc.
