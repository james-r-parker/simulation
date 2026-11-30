# E-CP-8: oracle and reference bars at turnInertia 0.5 (T7g)

Plan: [chase-physics.md](../../../docs/designs/chase-physics.md), task T7g, section "Tools under turn lag", Phase 2b.

## Prediction (written before the run)

> prey-weak and prey-crossing fall by at most a further 0.1 from 0.25; no bar drops to the random brains' upper bound

## Method

The cells of [E-CP-6](../E-CP-6/results.md) at `turnInertia` 0.5: every oracle of `js/evo/lesson-oracles.js` on its drill, `input-reader` on prey-crossing and `memoryless` on pack-converge, through `drillSubject` with `config: { turnInertia: 0.5 }`, seeds 1 and 1001, 64 trials each (128 per cell). The random brains are `RANDOM_BRAINS` (4) x 128 at 0.5 alone (512 trials). The 0 and 0.25 columns are E-CP-6's. A scratch script (not committed) made the same calls as E-CP-6's.

Current bar is the bar after E-CP-6 (T7b). Rule: the bar is the Wilson 95% lower bound, rounded down to 0.1, of the lowest of the 0, 0.25 and 0.5 readings, never above the current bar.

## Table

| Drill and subject          | At 0                   | At 0.25                | At 0.5                 | Random at 0.5          | Current bar | Rule bar | Flag                               |
| -------------------------- | ---------------------- | ---------------------- | ---------------------- | ---------------------- | ----------- | -------- | ---------------------------------- |
| food-ahead oracle          | 128/128 [0.971, 1.000] | 128/128 [0.971, 1.000] | 128/128 [0.971, 1.000] | 53/512 [0.080, 0.133]  | 0.9         | 0.9      |                                    |
| food-behind oracle         | 128/128 [0.971, 1.000] | 128/128 [0.971, 1.000] | 128/128 [0.971, 1.000] | 16/512 [0.019, 0.050]  | 0.9         | 0.9      |                                    |
| two-foods oracle           | 121/128 [0.891, 0.973] | 118/128 [0.862, 0.957] | 112/128 [0.807, 0.922] | 12/512 [0.013, 0.041]  | 0.8         | 0.8      |                                    |
| prey-ahead oracle          | 36/128 [0.211, 0.365]  | 34/128 [0.197, 0.348]  | 33/128 [0.190, 0.340]  | 0/512 [0.000, 0.007]   | 0.1         | 0.1      |                                    |
| prey-too-big oracle        | 128/128 [0.971, 1.000] | 128/128 [0.971, 1.000] | 128/128 [0.971, 1.000] | 511/512 [0.989, 1.000] | 0.9         | 0.9      | REACHES RANDOM UPPER               |
| hunter-closing oracle      | 103/128 [0.728, 0.864] | 101/128 [0.710, 0.851] | 101/128 [0.710, 0.851] | 3/512 [0.002, 0.017]   | 0.4         | 0.4      |                                    |
| rock-refuge oracle         | 0/128 [0.000, 0.029]   | 0/128 [0.000, 0.029]   | 0/128 [0.000, 0.029]   | 0/512 [0.000, 0.007]   | 0           | 0        | bar is 0 already (recorded unable) |
| prey-crossing oracle       | 62/128 [0.400, 0.570]  | 56/128 [0.355, 0.524]  | 50/128 [0.310, 0.477]  | 0/512 [0.000, 0.007]   | 0.3         | 0.3      |                                    |
| prey-crossing input-reader | 118/128 [0.862, 0.957] | 114/128 [0.825, 0.934] | 110/128 [0.789, 0.909] | 0/512 [0.000, 0.007]   | 0.6         | 0.6      |                                    |
| hunter-flank oracle        | 101/128 [0.710, 0.851] | 100/128 [0.702, 0.844] | 101/128 [0.710, 0.851] | 0/512 [0.000, 0.007]   | 0.5         | 0.5      |                                    |
| kin-spared oracle          | 46/128 [0.281, 0.445]  | 46/128 [0.281, 0.445]  | 45/128 [0.274, 0.438]  | 0/512 [0.000, 0.007]   | 0.2         | 0.2      |                                    |
| pack-converge oracle       | 89/128 [0.611, 0.768]  | 88/128 [0.603, 0.761]  | 88/128 [0.603, 0.761]  | 0/512 [0.000, 0.007]   | 0.2         | 0.2      |                                    |
| pack-converge memoryless   | 126/128 [0.945, 0.996] | 127/128 [0.957, 0.999] | 128/128 [0.971, 1.000] | 0/512 [0.000, 0.007]   | 0.6         | 0.6      |                                    |
| prey-adrift oracle         | 128/128 [0.971, 1.000] | 128/128 [0.971, 1.000] | 128/128 [0.971, 1.000] | 0/512 [0.000, 0.007]   | 0.9         | 0.9      |                                    |
| prey-weak oracle           | 96/128 [0.668, 0.817]  | 86/128 [0.587, 0.747]  | 86/128 [0.587, 0.747]  | 0/512 [0.000, 0.007]   | 0.5         | 0.5      |                                    |
| prey-mid oracle            | 79/128 [0.531, 0.697]  | 73/128 [0.484, 0.653]  | 73/128 [0.484, 0.653]  | 0/512 [0.000, 0.007]   | 0.2         | 0.2      |                                    |

## Reading

- No bar moves: every reading at 0.5 has a Wilson lower bound at or above its current bar.
- prey-weak (86/128) and prey-mid (73/128) read the same at 0.5 as at 0.25; prey-crossing falls 56 to 50 (0.438 to 0.391), two-foods 118 to 112, the `input-reader` 114 to 110. All sit inside their 0.25 interval.
- prey-too-big stays flagged as in E-CP-6: random brains win 511/512, a property of the drill, not of the turn lag.
- rock-refuge stays at 0.

## Did the prediction hold?

Yes. prey-weak does not fall and prey-crossing falls by 0.047; no bar reaches the random upper bound for a reason of turn lag.
