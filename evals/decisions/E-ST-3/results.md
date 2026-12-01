# E-ST-3 - the keep rule for a still body read fainter

`faint` (`stillFaint` 0.5, `stillNear` 0.6) against `stillFaint` 1, 64 floor-on seeds x 200000 ticks,
`map-elites-v6`, one sha, `eval:compare --keep-rule` with the `present` guard.

## Prediction

Written before the run (stillness.md, Phase 2): no keep-rule guard reads `WORSE`, the `present` guard among them;
`eval.ambush_kill_share` stays above control with its interval above 0; `eval.chase_catch_share` and
`eval.hunter_catches_per_1k` read no worse. With no guard `WORSE`, `faint`'s values become the defaults (T10).

## Result

The prediction held.

| Metric                       | Off      | `faint`  | Change and interval             | Verdict       |
| ---------------------------- | -------- | -------- | ------------------------------- | ------------- |
| `eval.ambush_kill_share`     | 0.000323 | 0.000758 | +0.000435 [0.000147, 0.000767]  | no-difference |
| `eval.freeze_survival_gain`  | 0.000382 | 0.001041 | +0.000659 [-0.000119, 0.001545] | unverified    |
| `eval.chase_catch_share`     | 0.231    | 0.245    | +6.1% [0.0004, 0.0285]          | -             |
| `eval.hunter_catches_per_1k` | 1.200    | 1.217    | +1.5% [-0.103, 0.150]           | no-difference |
| `eval.spec_effective`        | 3.129    | 3.304    | +5.6% [-0.019, 0.372]           | no-difference |
| `eval.population_mean`       | 187.3    | 171.2    | -8.6% [-35.2, 2.7]              | -             |
| Hunter presence share        | 0.416    | 0.429    | 22 seeds higher, 26 lower       | -             |

| Guard                                | Reading                                           |
| ------------------------------------ | ------------------------------------------------- |
| `alive`                              | no-harm, 9 seeds harmed vs 17 recovered (p 0.169) |
| `under80`                            | no-harm, 9 vs 9 (p 1)                             |
| `held`                               | no-harm, 3 vs 3 (p 1)                             |
| `eval.hunter_catches_per_1k_settled` | no-harm, interval [-0.111, 0.176]                 |
| `present`                            | no-harm, 26 vs 22 (p 0.665)                       |
| keep rule                            | no harm detected                                  |

Ambush kills more than double with an interval above 0, but the share stays under 0.001, so its verdict is
`no-difference`. Under Phase 3's rule a harmless realistic mechanism stays, so `stillFaint` 0.5 is the default.
`compare.txt` holds the full output.
