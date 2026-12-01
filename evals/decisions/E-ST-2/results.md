# E-ST-2 - the stillness screen

`evals/screens/stillness.grid.json`: 16 floor-on seeds x 200000 ticks, `live` policy, four arms. `control` has
`stillFaint` 1 (off). `faint` is 0.5 / 0.6, `hidden` is 0.2 / 0.6 and `close` is 0.5 / 0.8 (`stillFaint` /
`stillNear`). A screen is a lead, never a verdict.

## Prediction

Written before the run (stillness.md, Phase 2):

- `eval.ambush_kill_share` rises from about 0.001 to 0.01 or more in `faint` and `hidden`.
- `eval.freeze_under_threat` moves up toward 0.
- `eval.freeze_survival_gain` reads above 0 in `hidden`.
- `eval.chase_catch_share` and the guards read no worse.
- `hidden` moves the detectors most and `close` least.

## Result

| Arm       | `eval.ambush_kill_share` (interval of the change) | `eval.freeze_survival_gain` | `eval.freeze_under_threat` | `eval.chase_catch_share` | Keep-rule guards |
| --------- | ------------------------------------------------- | --------------------------- | -------------------------- | ------------------------ | ---------------- |
| `control` | 0.0001                                            | 0.0010                      | -0.103                     | 0.228                    | -                |
| `faint`   | 0.0008 [0.0002, 0.0018]                           | 0.0005                      | -0.107                     | 0.233                    | no harm          |
| `hidden`  | 0.0018 [0.0004, 0.0075]                           | 0.0009                      | -0.104                     | 0.240                    | no harm          |
| `close`   | 0.0007 [-0.0001, 0.0079]                          | 0.0009                      | -0.109                     | 0.237                    | no harm          |

The prediction held in direction for ambush and failed in size.

- **Ambush:** kills from a still wait rise 6 to 17 times. The change's interval excludes 0 in `faint` and `hidden`, but
  the share stays under 0.002, against the 0.01 predicted. It reads `no-difference` under the 0.02 absolute share
  bar.
- **Freezing:** it does not pay yet. Neither freeze detector moves.
- **Guards:** no guard reads worse, and the hunter presence share is unchanged (0.377 against 0.377, 0.374 and 0.388).

No arm reads `better` on a Done metric, so the Phase 2 Done row is not met. No arm reads `WORSE`, so its Stop row is not
met either. Phase 3 sends a harmless realistic mechanism to the 64-seed keep rule even if neither detector moved.
`faint` goes as `E-ST-3`: `hidden` moved ambush the most, but it has the most seeds losing hunters (6 against 3).

`table.md`, `verdicts.json` and `compare-<arm>.txt` hold the full output.
