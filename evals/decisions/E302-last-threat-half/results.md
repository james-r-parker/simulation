# E302 - the prey's last-seen-threat unit at half strength

`instinctLastSeenThreat` 0.5 (`lt05.config.json`), 64 floor-on seeds x 200000 ticks, `map-elites-v6`, read against both
arms of E299 on the same seeds: R7 at 1 (`E299-last-threat/lastthreat.json`) and R7 off
(`E299-last-threat/control.json`). `eval:compare --keep-rule`, with the `present` guard.

## Prediction

Written before the run (senses-and-motor.md, after `E-SM-10`): against R7 at 1, `present` reads `better` and no guard
reads `WORSE`, the chase shaken share falls by under 0.03 and hunter catches per 1,000 rise; against R7 off, the chase
shaken share stays higher and `present` may still read `WORSE`. 0.5 replaces 1 when, against 1, no guard reads `WORSE`
and `present` reads `better`.

## Result

The prediction held, and 0.5 meets the adoption rule.

| Metric                       | R7 off | R7 at 1 | R7 at 0.5 | 0.5 against 1   | 0.5 against off |
| ---------------------------- | ------ | ------- | --------- | --------------- | --------------- |
| Hunter presence share        | 0.483  | 0.252   | 0.416     | 45 / 14 seeds   | 21 / 35 seeds   |
| `eval.chase_shaken_share`    | 0.629  | 0.672   | 0.658     | - (-0.014)      | - (+0.029)      |
| `eval.escape_share`          | 0.320  | 0.422   | 0.375     | - (-11.2%)      | - (+17.1%)      |
| `eval.hunter_catches_per_1k` | 1.269  | 0.931   | 1.200     | better (+28.9%) | no-difference   |
| `eval.births_per_1k`         | 0.215  | 0.192   | 0.204     | better (+6.2%)  | no-difference   |
| `eval.spec_effective`        | 3.332  | 2.969   | 3.129     | no-difference   | no-difference   |
| `eval.population_mean`       | 161.6  | 160.5   | 187.3     | - (+16.7%)      | - (+15.9%)      |

Presence seeds are those higher / lower by more than 0.05.

The keep rule's guards:

| Guard                                | 0.5 against 1                         | 0.5 against off                   |
| ------------------------------------ | ------------------------------------- | --------------------------------- |
| `alive`                              | no-harm, 14 harmed vs 17 (p 0.72)     | no-harm, 19 vs 15 (p 0.608)       |
| `under80`                            | no-harm, 12 vs 13 (p 1)               | no-harm, 13 vs 11 (p 0.839)       |
| `held`                               | no-harm, 2 vs 2 (p 1)                 | no-harm, 0 vs 2 (p 0.5)           |
| `eval.hunter_catches_per_1k_settled` | no-harm, interval [-0.065, 0.288]     | no-harm, interval [-0.202, 0.148] |
| `present`                            | better, 14 harmed vs 45 (p 0.0000653) | no-harm, 35 vs 21 (p 0.0814)      |
| keep rule                            | no harm detected                      | no harm detected                  |

`compare-vs-1.txt` and `compare-vs-off.txt` hold the full output.
