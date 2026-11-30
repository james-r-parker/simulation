# E-CP-6: oracle and reference bars under turn lag (T7a)

Plan: [chase-physics.md](../../../docs/designs/chase-physics.md), task T7a, section "Tools under turn lag".

## Prediction (written before the run)

> Every oracle reads inside its 0 interval except prey-weak and prey-crossing, which fall by at most 0.1; no bar drops to the random brains' upper bound

## Method

Every oracle of `js/evo/lesson-oracles.js` (`oracleSubject`) on its drill, the `input-reader` reference on prey-crossing and the `memoryless` reference on pack-converge (the two references with a bar in `test/evo/drill-scenarios-social.slow.test.js`), and the `RANDOM_BRAINS` (4) pooled random brains on every drill. `drillSubject` with `config: { turnInertia }` at 0 and 0.25, seeds 1 and 1001, 64 trials each, so 128 per cell; random brains are 4 x 128 per arm, pooled over both arms (1024 trials). Intervals are `wilsonInterval` (`js/evo/binomial.js`). `scripts/lesson-table.mjs` has no `--config` flag and does not play `memoryless`, so a scratch script calling `drillSubject` directly measured every cell (not committed; the cells are the same calls the table makes, with the config added).

Rule: the bar is the Wilson 95% lower bound of the lower of the two readings, rounded down to 0.1, never above the current bar; it must sit above the random brains' Wilson upper bound. A bar that would reach that bound or 0 is flagged, not committed.

## Table

| Drill and subject          | At 0 (wins/trials, Wilson 95%) | At 0.25                | Random upper (pooled, both arms) | Current bar | Rule bar | Flag                               |
| -------------------------- | ------------------------------ | ---------------------- | -------------------------------- | ----------- | -------- | ---------------------------------- |
| food-ahead oracle          | 128/128 [0.971, 1.000]         | 128/128 [0.971, 1.000] | 0.112 (95/1024)                  | 0.9         | 0.9      |                                    |
| food-behind oracle         | 128/128 [0.971, 1.000]         | 128/128 [0.971, 1.000] | 0.045 (33/1024)                  | 0.9         | 0.9      |                                    |
| two-foods oracle           | 121/128 [0.891, 0.973]         | 118/128 [0.862, 0.957] | 0.039 (28/1024)                  | 0.9         | 0.8      |                                    |
| prey-ahead oracle          | 36/128 [0.211, 0.365]          | 34/128 [0.197, 0.348]  | 0.004 (0/1024)                   | 0.1         | 0.1      |                                    |
| prey-too-big oracle        | 128/128 [0.971, 1.000]         | 128/128 [0.971, 1.000] | 0.999 (1022/1024)                | 0.9         | 0.9      | REACHES RANDOM UPPER               |
| hunter-closing oracle      | 103/128 [0.728, 0.864]         | 101/128 [0.710, 0.851] | 0.010 (4/1024)                   | 0.4         | 0.4      |                                    |
| rock-refuge oracle         | 0/128 [0.000, 0.029]           | 0/128 [0.000, 0.029]   | 0.004 (0/1024)                   | 0           | 0.0      | bar is 0 already (recorded unable) |
| prey-crossing oracle       | 62/128 [0.400, 0.570]          | 56/128 [0.355, 0.524]  | 0.004 (0/1024)                   | 0.3         | 0.3      |                                    |
| prey-crossing input-reader | 118/128 [0.862, 0.957]         | 114/128 [0.825, 0.934] | 0.004 (0/1024)                   | 0.6         | 0.6      |                                    |
| hunter-flank oracle        | 101/128 [0.710, 0.851]         | 100/128 [0.702, 0.844] | 0.004 (0/1024)                   | 0.5         | 0.5      |                                    |
| kin-spared oracle          | 46/128 [0.281, 0.445]          | 46/128 [0.281, 0.445]  | 0.004 (0/1024)                   | 0.2         | 0.2      |                                    |
| pack-converge oracle       | 89/128 [0.611, 0.768]          | 88/128 [0.603, 0.761]  | 0.004 (0/1024)                   | 0.2         | 0.2      |                                    |
| pack-converge memoryless   | 126/128 [0.945, 0.996]         | 127/128 [0.957, 0.999] | 0.004 (0/1024)                   | 0.6         | 0.6      |                                    |
| prey-adrift oracle         | 128/128 [0.971, 1.000]         | 128/128 [0.971, 1.000] | 0.004 (0/1024)                   | 0.9         | 0.9      |                                    |
| prey-weak oracle           | 96/128 [0.668, 0.817]          | 86/128 [0.587, 0.747]  | 0.004 (0/1024)                   | 0.7         | 0.5      |                                    |
| prey-mid oracle            | 79/128 [0.531, 0.697]          | 73/128 [0.484, 0.653]  | 0.004 (0/1024)                   | 0.2         | 0.2      |                                    |

## Reading

- Bars that move under the rule: two-foods 0.9 to 0.8 (118/128 at 0.25, lower bound 0.862) and prey-weak 0.7 to 0.5 (86/128 at 0.25, lower bound 0.587). Every other bar holds.
- prey-weak falls from 96/128 to 86/128 (0.750 to 0.672), prey-crossing from 62 to 56 (0.484 to 0.438), two-foods 121 to 118, prey-mid 79 to 73, hunter-closing 103 to 101. All sit inside their 0 interval.
- prey-too-big is flagged: the pooled random brains win 1022/1024 (upper bound 0.999) at both arms, so its current bar of 0.9 already sits under the random upper bound and any bar would. This is a property of the drill (the win is not biting the oversized prey), not of turn lag: oracle reads 128/128 at both 0 and 0.25. The bar is not committed to move; the drill is not a discriminating check for a hunting oracle and T7b reports it.
- rock-refuge stays at 0 (0/128 at both, recorded unable to win); not a new flag.
- No other bar reaches the random upper bound (0.004 to 0.112) or 0.

## Did the prediction hold?

First clause: yes. Every oracle reads inside its 0 interval at 0.25 (prey-weak is closest to the edge: 0.672 against an interval at 0 that starts at 0.668), and prey-weak (-0.078) and prey-crossing (-0.047) fall by under 0.1. Two others also fall (prey-mid -0.047, two-foods -0.023) but inside their intervals. Second clause: no bar drops to the random upper bound because of turn lag, but prey-too-big is flagged for a reason that already holds at 0 (random brains win it), which the prediction did not anticipate.
