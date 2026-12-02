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

## The baseline re-read (2026-12-02)

E305 replaces E279 as the shared reference baseline (season 13, `rulesHash` `4bd92a46255a3a43`). Power over all 457
registered metrics at 16, 32 and 64 seeds with `--include-watch` on `defaults-floor-on-E305.json`, run in four
disjoint metric batches: `evals/power/power-E305.json`, and with its source hash and batches
`evals/power/metric-noise-E305.json`. Liveness was re-read on the same report. 181 of 457 metrics are verified (209
before), 273 unverified, 3 deprecated.

- **The strike-miss twin is verified at 16 seeds**, as predicted; the old ratio is verified at 64. `eval.carcass_hunter_share_pooled`
  stays verified, now at 64 seeds (0.075 / 0.05 absolute at 32 / 64, against 0.2 / 0.15 for the old share).
  `eval.gap_crossers_pooled` fails through 64.
- **D9, a defect in the share bar.** Every share was judged against an absolute 0.05, so a share whose level is under
  0.05 passed on the grid's smallest step (0.03), a change larger than the share itself; `eval:power` plants the shift
  unclamped, so a falling share is scored below 0. `eval.herd_carcass_meal_share_pooled` read verified that way. A live
  share whose mean is above 0 and under 0.05 now reads against the relative 0.20 bar. 29 shares lose `verified`
  through it: `eval.ambush_kill_share`, `eval.birth_source_share.floor`, `eval.chase_cover_use_share`, `eval.circling_share`, `eval.cold_stress_share`, `eval.disease_deaths_share`, `eval.effect_share.staggered`, `eval.food_contact_bite_share_pooled`, `eval.food_species_share.nut`, `eval.food_species_share.toxiccap`, `eval.herd_carcass_share.defender`, `eval.herd_carcass_share.forager`, `eval.herd_carcass_share.predator`, `eval.herd_carcass_share.reproducer`, `eval.herd_carcass_share.scout`, `eval.hunter_birth_source_share.floor`, `eval.hunter_birth_source_share.mate-hunter-parent`, `eval.hunter_carrion_idle_share`, `eval.hunter_death_share.disease`, `eval.hunter_death_share.trampled`, `eval.hunter_income_share.herd`, `eval.input_active_share.prey`, `eval.input_active_share.threat`, `eval.memory_out_flat_share`, `eval.recruit_censored_share`, `eval.scavenge_approach_share`, `eval.sick_share`, `eval.toxic_death_share`, `eval.trampled_share`.
- **Season 13 drift.** 15 more lose `verified`: `eval.alarm_calls_with_threat_per_1k`, `eval.basin_family_effective.west`, `eval.collision_death_share`, `eval.effect_share.hoarse`, `eval.full_contact_bite_share`, `eval.herd_carcass_meal_share`, `eval.herd_season_shift`, `eval.hunter_first_kill_rmst`, `eval.hunter_kill_conversion_by_age.1k-2k`, `eval.hunter_kill_rate_by_source.split-hunter-parent`, `eval.hunter_starve_age_median`, `eval.recruit_lineage_share`, `eval.recruit_matured_share`, `eval.refuge_use_under_threat`, `eval.reward_events_per_1k.bite`. 16 gain it: `eval.basin_family_effective`, `eval.basin_lineage_effective`, `eval.bite_wish_with_prey_in_jaws`, `eval.cap_share`, `eval.density_intake_slope`, `eval.edge_ref_split_births_per_prey`, `eval.forager_range_per_1k`, `eval.forager_travel_per_1k`, `eval.hunter_find_patch_distance`, `eval.hunter_kill_rate_by_source.spec-flip`, `eval.hunter_patch_distance`, `eval.hunter_range_per_1k`, `eval.hunter_travel_per_1k`, `eval.strike_miss_energy_ratio`, `eval.strike_miss_energy_ratio_pooled`, `eval.winter_pop_ratio`.
- **Seven metrics miss the liveness bar** and gain an `expectedFlat` reason. Six are null on 13 to 20% of seeds (8% or
  less on E279): the hunter conversion pair and `eval.pack_prey_size_ratio` where hunters die out (25 seeds),
  the two refuge ring metrics (17 seeds) and `eval.leak_lineage_spread` (23). `eval.memory_out_noisy_share` differs from 0 on 5 seeds.
  Plans naming the hunter conversion gain or the refuge exit share now read them "judged only when" hunters persist or prey use the rings.
- **A world finding, not a metric one:** season 13 worlds are smaller. Mean population 165 against 186 on E279; 54 of
  128 floor-on seeds end with no hunter (46 on E279); 9 seeds average under 60 agents (5).
