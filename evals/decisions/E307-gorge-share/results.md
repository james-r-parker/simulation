# E307 - killGorgeShare 0.5 and 0.6 against 0.4

Screen: `evals/screens/gorge-share.grid.json`, 16 seeds x 200000 ticks, policy `live`, floor on, on `89104377`. Reports
and the screen table are in `evals/screens/results/gorge-share/`. Prediction written first in `evals/ledger/E307.json`.

| Metric                                       | 0.4 (control) | 0.5   | 0.6   | Predicted        | Read at 16 seeds            |
| -------------------------------------------- | ------------- | ----- | ----- | ---------------- | --------------------------- |
| `eval.hunter_death_share.starved`            | 0.793         | 0.793 | 0.778 | lower            | needs 64 seeds              |
| `eval.hunter_median_lifespan`                | 1015          | 1021  | 1107  | higher           | needs 64 seeds              |
| `eval.hunter_kills_per_life_mean`            | 1.23          | 1.09  | 1.13  | higher           | needs 32 seeds              |
| `eval.hunter_catches_per_1k_settled` (guard) | 1.45          | 1.30  | 1.27  | no difference    | needs 64 seeds              |
| `eval.hunter_global_extinctions`             | 16.4          | 12.5  | 14.4  | fewer            | watch, interval spans 0     |
| `eval.hunter_income_share.carcass`           | 0.150         | 0.128 | 0.100 | lower (the cost) | interval excludes 0 on both |
| `eval.food_energy_per_1k`                    | 371           | 376   | 399   | -                | no-difference               |
| `eval.median_lifespan`                       | 3416          | 3405  | 3290  | -                | no-difference               |

Where the control world's hunters fail:

| Reading                            | Control |
| ---------------------------------- | ------- |
| `eval.chase_catch_share`           | 0.233   |
| `eval.chase_net_energy`            | +36.7   |
| `eval.chase_failed_energy`         | -65.8   |
| `eval.chase_ticks_p50`             | 48      |
| `eval.chase_giveup_share`          | 0.43    |
| `eval.hunter_juvenile_death_share` | 0.87    |
| `eval.hunter_starve_age_median`    | 978     |
| `eval.hunter_first_kill_km_median` | 583     |
| `eval.hunter_income_share.bite`    | 0.66    |
| `eval.hunter_income_share.kill`    | 0.19    |

Outcome: falsified. A chase already pays in the world; hunters die young, mostly before their first kill, so the take
per kill is not the lever. No 64-seed keep-rule pair was run and `killGorgeShare` stays 0.4. The next record is the
juvenile's first meal (`predator:first-meal`, role-budget.md).
