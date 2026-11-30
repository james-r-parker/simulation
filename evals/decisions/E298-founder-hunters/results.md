# E298 - fewer founder hunters

The main world with about one founder in four a hunter (the default uniform draw; control `E297-start-density/ctl.json`)
against one in ten (`founderPreyShare` 0.9, `p90.options.json`) and one in twenty (0.95, `p95.options.json`), 32 seeds x
200000 ticks, `map-elites-v6`, every later entrant on the default rule.

## Prediction

Written before the run (`evals/ledger/E298.json`): trace population at tick 5000 above 65 against 49, fewer than 18 of 32
seeds with no hunter at tick 10000, `eval.population_mean` up 10% or more, `eval.diversity` and
`eval.hunter_catches_per_1k` no worse.

## Result

The prediction failed. The opening prey crash is milder, but the hunters die out as often and the run means do not
move.

| Tick   | default: pop / hunters / no hunter | 0.9: pop / hunters / no hunter | 0.95: pop / hunters / no hunter |
| ------ | ---------------------------------- | ------------------------------ | ------------------------------- |
| 1000   | 84 / 16.8 / 0                      | 91 / 8.3 / 0                   | 94 / 4.7 / 0                    |
| 3000   | 56 / 7.5 / 0                       | 66 / 3.9 / 2                   | 70 / 2.8 / 7                    |
| 5000   | 49 / 3.7 / 6                       | 61 / 2.0 / 9                   | 63 / 2.0 / 14                   |
| 10000  | 115 / 3.6 / 18                     | 148 / 2.4 / 19                 | 136 / 4.3 / 14                  |
| 200000 | 299 / 3.5 / 14                     | 313 / 4.6 / 9                  | 245 / 15.2 / 13                 |

| Metric                       | default | 0.9    | 0.95   | Verdict (0.9 / 0.95)             |
| ---------------------------- | ------- | ------ | ------ | -------------------------------- |
| `eval.population_mean`       | 190.9   | 200.5  | 182.0  | - (+5.1%) / - (-4.7%)            |
| `eval.hunter_catches_per_1k` | 1.345   | 1.321  | 1.370  | no-difference both               |
| `eval.diversity`             | 0.0683  | 0.0704 | 0.0675 | no-difference both               |
| `eval.food_energy_per_1k`    | 382.5   | 407.8  | 423.7  | better (+6.6%) / better (+10.8%) |
| `eval.median_lifespan`       | 3378    | 3243   | 3157   | no-difference / worse (-6.5%)    |

The founder hunters starve at about the same rate whatever their number: about four in five are dead by tick 5000 in
every arm, though the 0.95 arm has the most prey per hunter. So the opening hunter loss is the founders failing to
hunt, not the prey running out; the overkill share of the prey crash is the gap between 49 and about 62 at tick 5000.

`compare-p90.txt` and `compare-p95.txt` hold the full `eval:compare` output.
