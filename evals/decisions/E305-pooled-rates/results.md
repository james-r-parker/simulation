# E305 - the pooled rate family (metric-noise T4)

128 seeds x 200000 ticks, `map-elites-v6`, today's defaults (season 13: R7 at 0.5, stillness on):
`evals/power/defaults-floor-on-E305.json` and, with `evals/floor-off-config.json`,
`evals/power/defaults-floor-off-E305.json`. Power at 16, 32 and 64 seeds with `--include-watch` for the three pooled
twins and their old metrics: `power-rates-floor-on.json` and `power-rates-floor-off.json` beside this file.

## The prediction

Written before the run (metric-noise.md, "Pooled rate family"):

- `eval.strike_miss_energy_ratio_pooled` and `eval.herd_carcass_meal_share_pooled` detect a smaller 64-seed change than
  their old metrics on both floor settings, and at least one reaches `verified`.
- `eval.gap_crossers_pooled` detects no smaller change.

It held for the strike miss ratio and for gap crossers. The herd carcass reading is a bar artefact, not a gain.

| Metric                                 | Floor | A/A false positives 16 / 32 / 64 | Detectable change 16 / 32 / 64 |
| -------------------------------------- | ----- | -------------------------------- | ------------------------------ |
| `eval.strike_miss_energy_ratio_pooled` | on    | 0.052 / 0.047 / 0.044            | 0.2 / 0.15 / 0.1 rel           |
| `eval.strike_miss_energy_ratio`        | on    | 0.095 / 0.092 / 0.067            | 0.75 / 0.3 / 0.2 rel           |
| `eval.strike_miss_energy_ratio_pooled` | off   | 0.048 / 0.050 / 0.041            | 0.2 / 0.15 / 0.1 rel           |
| `eval.strike_miss_energy_ratio`        | off   | 0.108 / 0.078 / 0.058            | 0.75 / 0.5 / 0.3 rel           |
| `eval.herd_carcass_meal_share_pooled`  | on    | 0.000 / 0.000 / 0.000            | 0.03 / 0.03 / 0.03 abs         |
| `eval.herd_carcass_meal_share`         | on    | 0.117 / 0.120 / 0.088            | 0.2 / 0.1 / 0.075 abs          |
| `eval.herd_carcass_meal_share_pooled`  | off   | 0.000 / 0.000 / 0.000            | 0.03 / 0.03 / 0.03 abs         |
| `eval.herd_carcass_meal_share`         | off   | null in a seed                   | -                              |
| `eval.gap_crossers_pooled`             | on    | 0.043 / 0.056 / 0.067            | - / - / 1 rel                  |
| `eval.gap_crossers`                    | on    | 0.084 / 0.071 / 0.069            | - / - / 0.75 rel               |
| `eval.gap_crossers_pooled`             | off   | 0.068 / 0.053 / 0.054            | - / 1 / 0.75 rel               |
| `eval.gap_crossers`                    | off   | 0.087 / 0.060 / null             | - / 1 / -                      |

## Reading

- **Strike miss ratio:** pooling pays. The twin detects a change two to four times smaller than the old ratio on both
  floor settings, with false positives near 0.05. The pooled level is 0.425 against a seed mean of 0.496 (floor on).
  Busy hunting worlds miss less per unit of income, so the quiet worlds' outlying ratios weigh less.
- **Herd carcass meal share:** not a gain. The pooled share is 0.0136 (seed mean 0.0544), so the smallest change the
  grid tests, 0.03 absolute, is more than twice the share itself. The interval never excludes 0, which is why false
  positives read 0. A share this small needs a relative bar, or a scene where herd carcass matters, before it can
  be read.
- **Gap crossers:** no gain, as predicted. Floor on, the pooled rate (13.96) is far from the seed mean (35.64): a few
  worlds with many lineages and few crossings dominate the pool.

## Status

The registry's power and liveness tables are generated from one reference baseline, E279, from season 12. E305 ran on
today's season 13 rules, so its rows cannot be spliced into E279's table. All three twins stay unverified until the
whole baseline is re-read on E305 (`node scripts/metric-power-write.mjs --write` on a full `eval:power` of
`defaults-floor-on-E305.json`), which is its own task. That re-read is expected to verify
`eval.strike_miss_energy_ratio_pooled`.
