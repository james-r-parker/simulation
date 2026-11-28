# E-SM-2 - signal census on the live policy (senses-and-motor Phase 3, T10)

**Prediction (recorded in the doc before the run).** The alarm, hunt-call, smoke and refuge inputs are dead or unused;
`BITE` chatters more than `THRUST` changes sign; the food hits swap slots on more than a tenth of ticks in a patch.

**Run.** `npm run audit:signals -- --seeds 16 --ticks 200000 --workers 12 --out evals/decisions/E-SM-2/census.txt`
(seeds 1 to 16, policy `map-elites-v6` = the live policy, the live defaults so the floor is on; no `--config`). Commit
`418115f7` (the batch `batch/2026-11-28-fair-chase-3` at the start; no sim or evo file changed), config hash
`88e1498c0c3acbc6`, 17.6 minutes at 12 workers (18:58 to 19:15 UTC, 2026-11-28). The full table is `census.txt`; the log
is `.sim/logs/audit-signals-1x16.jsonl` (`SignalCensusRow`). Census: 32 agents sampled every 50 ticks (`CENSUS_EVERY`,
`CENSUS_AGENTS`); "use" is the mean absolute weight leaving an input over the mean of all inputs.

## Result

The brain reads 106 inputs and writes 11 outputs on the defaults: 19 dead (nonzero under 0.01), 0 unused, 87 alive.

| Reading                                      | Value                                                                                                                                |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Dead inputs (19)                             | smoke rays 42 to 47; alarm 93 to 95; hunt call 96 to 98; hunt here, left, right 90 to 92; `bitten recently` 79; threat hit 2 9 to 11 |
| Refuge inputs 102 to 105                     | alive: bearing sin and cos nonzero 1.000 (sd 0.70), `refuge near` nonzero 0.647                                                      |
| Use (weight leaving an input, relative mean) | 0.85 to 1.33 for every input; none under 0.1, so no input is `unused`; the dead ones sit lowest (0.85 to 0.91)                       |
| Action fire share                            | THRUST 0.774, BITE 0.644, SPRINT 0.531, MATE 0.475; ALARM, SMOKE, HUNT 0.000 (outputs sit at -0.96); SPLIT never above 0             |
| Chatter per 100 agent-ticks                  | THRUST 0.34, SPRINT 0.23, MATE 0.24, BITE 0.23, ALARM, SMOKE and HUNT 0.00                                                           |
| Pooled-hit swap rate (both hits present)     | food 0.096, other 0.098, kin 0.127, megafauna 0.153, prey 0.186, threat 0.206, wall 0.084, obstacle 0.095                            |
| Flash rate (body in vision, no ray holds it) | threat 0.559, kin 0.361, prey 0.326, food 0.272, other 0.203 (an upper bound: an occluded body counts)                               |

## Did the prediction hold

Partly. Three clauses, three readings:

1. **Alarm, hunt call, smoke, refuge dead or unused: half held.** Alarm, hunt call and smoke are dead (and so are the
   hunt-here inputs, `bitten recently` and the second threat hit). The refuge inputs are alive: the bearing is always
   nonzero and `refuge near` is nonzero on 0.65 of samples. The refuge is sensed; the open question is whether anyone uses
   it (T11, `rock-refuge`). The call inputs are dead because their outputs never fire: ALARM, SMOKE and HUNT fire share is
   0.000 and the three sit at about -0.96, so no body ever emits what the inputs would carry.
2. **`BITE` chatters more than `THRUST` changes sign: falsified.** `BITE` 0.23 against `THRUST` 0.34 state changes per
   100 agent-ticks on ticks where the inputs hardly moved. Both are under one change per 200 ticks: no action flickers.
3. **Food hits swap slots on more than a tenth of ticks: falsified, narrowly.** 0.096 for food (and 0.098 for other). The
   high rates are threat (0.21) and prey (0.19), classes with few hits, where a second hit is rare.

Beyond the prediction: no input is `unused`. The use ratio sits between 0.85 and 1.33 for all 106, so the live archive's
weights show no sign that selection has shaped which inputs matter at 200000 ticks (the dead inputs are not even
down-weighted). The flash rate of a threat is 0.56: a threat is in vision on a ray that holds no hit on over half of
samples (an upper bound, occlusion counts).

## Reading

The interface carries no fault the census can see; what it shows is a population that never speaks (ALARM, SMOKE, HUNT
at -0.96) and so a channel that is dead for want of a sender, which is the question of
[prey-guilds.md](../../../docs/designs/prey-guilds.md) (T4a, T9a). Pooled-hit swap and flash are not the cause of the
hunt gap on these numbers: food swaps on under a tenth of ticks, and the flash rate is an upper bound.

## Outcome to task

| Step              | Record                                                                                                                                                                                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0 Detector        | The census passed its planted-case tests (`test/evo/signal-census.test.js`, `signal-census-ticks.test.js`) and the slow run; the rows are plausible (rays 0 to 1, the dead inputs match zero outputs).                                                                                                 |
| 1 Observation     | 16 seeds x 200000 ticks, the live policy: 19 of 106 inputs dead, 0 unused, use 0.85 to 1.33; ALARM, SMOKE and HUNT fire share 0.000; food swap 0.096; BITE chatter 0.23 against THRUST 0.34. The bar: a dead input is under 0.01 nonzero.                                                              |
| 2 Theory          | The call channels are dead for want of a sender, not for want of a receiver: a brain that never raises ALARM, SMOKE or HUNT leaves their inputs at 0, so no weight on them can pay. Falsifiable by the lesson probes: `repel-hunter` and `warn-kin` (prey-guilds T4a, T9a) reached from random brains. |
| 3 Principle check | No change proposed: a census finding is a detector reading. Anything built on it must not add a call reward (rule 9) and no input is added to fit a task. Nothing refused.                                                                                                                             |
| 4 Prediction      | Held in part (above). The next detector is the learn probe on `warn-kin` and `repel-hunter` (E-SM-3 reads the seven senses lessons only).                                                                                                                                                              |
| 5 Task rows       | No row in this doc: the dead call channels are prey-guilds' (T4a, T9a read the lesson; the instinct prior, brain-capacity-and-memory, takes a lesson the probe cannot reach). The refuge reading goes to T11's `rock-refuge` row.                                                                      |
