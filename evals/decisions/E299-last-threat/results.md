# E299 - the prey's last-seen-threat unit (R7)

The defaults (control) against `instinctLastSeenThreat` 1 (`lastthreat.config.json`), 64 matched floor-on seeds x 200000
ticks, `map-elites-v6`, one sha, `eval:compare --keep-rule`.

## Prediction

Written before the run (senses-and-motor.md `E-SM-9`, `evals/ledger/E299.json`): no guard reads WORSE;
`eval.chase_shaken_share` rises by 0.02 or more; `eval.chase_escape_share` rises; `eval.hunter_catches_per_1k` falls
by under a tenth.

## Result

The unit works for the prey, and the hunters pay more than predicted. The keep rule reads no harm.

| Metric                             | Control | On     | Verdict                         |
| ---------------------------------- | ------- | ------ | ------------------------------- |
| `eval.chase_shaken_share`          | 0.629   | 0.672  | - (+0.043, interval excludes 0) |
| `eval.escape_share`                | 0.320   | 0.422  | - (+31.9%, interval excludes 0) |
| `eval.chase_escape_share`          | 0.340   | 0.315  | - (-7.4%)                       |
| `eval.hunter_catches_per_1k`       | 1.269   | 0.931  | worse (-26.7%)                  |
| `eval.median_lifespan`             | 3318    | 3499   | better (+5.5%)                  |
| `eval.births_per_1k`               | 0.215   | 0.192  | worse (-10.8%)                  |
| `eval.spec_effective`              | 3.332   | 2.969  | worse (-10.9%)                  |
| `eval.hunter_median_lifespan`      | 1192    | 977    | - (-18.1%)                      |
| `eval.hunter_juvenile_death_share` | 0.837   | 0.889  | worse                           |
| `eval.pursuit_kill_share`          | 0.648   | 0.720  | better                          |
| `eval.chase_reacquire_share`       | 0.351   | 0.398  | better                          |
| `eval.population_mean`             | 161.6   | 160.5  | - (-0.7%)                       |
| `eval.diversity`                   | 0.0631  | 0.0648 | no-difference                   |

The keep rule's guards:

- alive: 18 seeds harmed against 11, p 0.265;
- under 80: 15 against 12, p 0.701;
- held: 1 against 3, p 0.625;
- settled hunter catches: diff -0.132, interval [-0.314, 0.078].

The prediction held on the shaken share and failed on the catches: the prey shake off more chases and live longer, and
the hunters starve younger, catching about a quarter less. Births and the specialisation mix fall with them.

`compare.txt` holds the full `eval:compare` output.
