# E297 - starting density

The main world at `initialAgents` 100 (control, the default) against 300 (`init300.config.json`), 32 seeds x 200000
ticks, `map-elites-v6`, everything else default (`instinctLastSeen` 1).

## Prediction

Written before the run (`evals/ledger/E297.json`): `eval.population_mean` under +10%, the opening (ticks 1000 to 10000)
fuller with more hunters alive, `eval.hunter_catches_per_1k` no-difference.

## Result

The prediction failed: the fuller start is worse.

| Metric                        | 100    | 300    | Verdict        |
| ----------------------------- | ------ | ------ | -------------- |
| `eval.hunter_catches_per_1k`  | 1.345  | 1.107  | worse (-17.7%) |
| `eval.population_mean`        | 190.9  | 161.6  | - (-15.3%)     |
| `eval.food_energy_per_1k@20k` | 368.9  | 306.2  | worse (-17.0%) |
| `eval.spec_effective`         | 3.391  | 3.064  | worse (-9.6%)  |
| `eval.diversity`              | 0.0683 | 0.0578 | worse (-15.4%) |
| `eval.chase_reacquire_share`  | 0.3437 | 0.3817 | better         |

Mean trace population and hunters, and the seeds with no hunter:

| Tick   | 100: pop / hunters / no hunter | 300: pop / hunters / no hunter |
| ------ | ------------------------------ | ------------------------------ |
| 1000   | 84 / 16.8 / 0                  | 218 / 64.5 / 0                 |
| 3000   | 56 / 7.5 / 0                   | 95 / 26.8 / 0                  |
| 5000   | 49 / 3.7 / 6                   | 55 / 14.3 / 0                  |
| 10000  | 115 / 3.6 / 18                 | 84 / 6.3 / 10                  |
| 20000  | 147 / 4.9 / 16                 | 121 / 3.8 / 17                 |
| 200000 | 299 / 3.5 / 14                 | 258 / 7.4 / 17                 |

Both starts crash to about 50 by tick 5000: the founders' hunters eat the opening crowd and starve, the nursery's
overkill at world scale. A bigger start feeds a bigger hunter boom and the same crash, and the bottleneck costs
diversity and the specialisation mix. The population then grows on its own to about 300 by tick 200000, below the
500 cap, whatever the start.

`compare.txt` holds the full `eval:compare` output.
