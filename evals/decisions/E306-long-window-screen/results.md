# E306 - the long-window family screen (metric-noise Phase 2)

A screen of saved reports, no new runs. E277 ran 128 seeds per floor setting for 600000 ticks and E279 128 seeds for
200000 ticks, both on the season 12 rules, with every registered metric computed over the whole run. Power at 16, 32
and 64 seeds with `--include-watch` for the 26 old metrics whose Phase 2 candidate is an annual, long or seed-median
definition: `power-600k-*.json` and `power-200k-*.json` beside this file. A whole-run metric over 600000 ticks spans the
same complete years an annual candidate averages, so the old metric's power at 600000 ticks bounds what its annual twin
can gain. No prediction was written before the screen.

## Detectable change at 16 / 32 / 64 seeds

Relative to the mean, except `eval.lineage_dominance` and `eval.spec_dominance` (absolute shares). `-` is above the grid
or not measured (null on too many seeds).

| Old metric                       | Candidate                                    | Floor on, 200000   | Floor on, 600000   | Floor off, 200000 | Floor off, 600000  |
| -------------------------------- | -------------------------------------------- | ------------------ | ------------------ | ----------------- | ------------------ |
| `eval.basin_families`            | `eval.basin_families_annual`                 | 0.5 / 0.5 / -      | 0.5 / 0.3 / 0.2    | - / - / -         | - / - / -          |
| `eval.basin_family_effective`    | `eval.basin_family_effective_annual`         | 0.5 / - / -        | 0.3 / 0.2 / 0.15   | - / - / -         | - / - / -          |
| `eval.basin_lineage_effective`   | `eval.basin_lineage_effective_annual`        | 0.5 / 0.3 / -      | 0.3 / 0.2 / 0.15   | - / - / -         | - / - / -          |
| `eval.basin_pop_cv`              | `eval.basin_pop_cv_annual`                   | - / 0.75 / 0.75    | - / - / 1          | - / 0.75 / 0.5    | - / - / 0.75       |
| `eval.basin_recolonisations`     | `eval.basin_recolonisations_annual_rate`     | - / - / -          | - / 1 / 0.75       | - / - / -         | - / 1 / 0.75       |
| `eval.boom_bust_count`           | `eval.boom_bust_count_annual_rate`           | 1 / 0.75 / 0.5     | 0.75 / 0.5 / 0.5   | 1 / 0.75 / 0.5    | 0.75 / 0.5 / 0.5   |
| `eval.defender_repel_per_1k`     | `eval.defender_repel_per_1k_long`            | - / 1 / 0.75       | 1 / 0.75 / 0.5     | - / - / 1         | - / - / -          |
| `eval.deliberate_food_trend`     | `eval.deliberate_food_trend_annual_pooled`   | - / - / -          | - / - / -          | - / - / -         | - / - / -          |
| `eval.floor_episodes`            | `eval.floor_episodes_annual_rate`            | - / - / -          | - / - / 1          | - / - / -         | - / - / -          |
| `eval.herd_gap_crossings`        | `eval.herd_gap_crossings_long`               | - / - / -          | - / - / -          | - / - / -         | - / - / -          |
| `eval.herd_recolonisations`      | `eval.herd_recolonisations_annual_rate`      | - / - / -          | - / - / -          | - / - / -         | - / - / -          |
| `eval.herd_season_shift`         | `eval.herd_season_shift_annual`              | 0.5 / 0.3 / 0.2    | 0.3 / 0.2 / 0.15   | 0.5 / 0.3 / 0.2   | 0.3 / 0.2 / 0.15   |
| `eval.hunter_ticks_last_quarter` | `eval.hunter_ticks_last_quarter_annual`      | - / 1 / 0.75       | 1 / 0.75 / 0.5     | - / - / 0.75      | - / 0.75 / 0.5     |
| `eval.lineage_dominance`         | `eval.lineage_dominance_annual`              | 0.2 / 0.15 / 0.1   | 0.2 / 0.15 / 0.075 | 0.2 / 0.15 / 0.1  | 0.2 / 0.15 / 0.1   |
| `eval.population_mean`           | `eval.population_mean_seed_median`           | 0.5 / 0.5 / 0.3    | 0.5 / 0.3 / 0.2    | 0.75 / 0.5 / 0.3  | 0.75 / 0.5 / 0.3   |
| `eval.pred_prey_lag_corr`        | `eval.pred_prey_lag_corr_annual_pooled`      | - / - / -          | - / - / -          | - / - / -         | - / - / -          |
| `eval.predator_births`           | `eval.predator_births_annual_rate`           | 1 / 0.75 / 0.5     | 0.75 / 0.5 / 0.3   | 1 / 0.75 / 0.5    | 1 / 0.5 / 0.5      |
| `eval.predator_share_cv`         | `eval.predator_share_cv_annual`              | 0.75 / 0.5 / 0.3   | 0.75 / 0.3 / 0.3   | 0.75 / 0.5 / 0.3  | 0.75 / 0.5 / 0.3   |
| `eval.prey_extinctions`          | `eval.prey_extinctions_annual_rate`          | 0.75 / 0.5 / 0.3   | 0.5 / 0.5 / 0.3    | 0.75 / 0.5 / 0.3  | 0.5 / 0.5 / 0.3    |
| `eval.prey_summer_min`           | `eval.prey_summer_min_annual_median`         | - / 0.75 / 0.75    | - / 1 / 0.75       | - / 1 / 0.75      | - / 1 / 0.75       |
| `eval.skill_trend`               | `eval.skill_trend_annual_pooled`             | - / - / -          | - / - / -          | - / - / -         | - / - / -          |
| `eval.spec_dominance`            | `eval.spec_dominance_annual`                 | 0.15 / 0.1 / 0.075 | 0.15 / 0.1 / 0.075 | 0.2 / 0.15 / 0.1  | 0.15 / 0.1 / 0.075 |
| `eval.style_separation`          | `eval.style_separation_long`                 | 1 / 0.75 / 0.5     | 1 / 0.75 / 0.5     | - / 0.75 / 0.5    | - / 0.75 / 0.5     |
| `eval.winter_basin_density`      | `eval.winter_basin_density_annual_pooled`    | 1 / 0.5 / 0.5      | 0.5 / 0.3 / 0.2    | - / - / -         | 0.75 / 0.75 / 0.5  |
| `eval.winter_pop_ratio`          | `eval.winter_pop_ratio_annual_pooled`        | 0.5 / 0.3 / 0.3    | 0.3 / 0.15 / 0.1   | 0.75 / 0.5 / 0.3  | 0.5 / 0.3 / 0.2    |
| `eval.winter_shelter_distance`   | `eval.winter_shelter_distance_annual_pooled` | - / - / 1          | - / - / 1          | - / - / -         | - / - / -          |

## Reading

- **Counts and rare events gain nothing that reaches the bar.** `eval.boom_bust_count`, `eval.predator_births`,
  `eval.prey_extinctions`, `eval.floor_episodes`, `eval.basin_recolonisations`, `eval.herd_recolonisations`,
  `eval.defender_repel_per_1k`, `eval.hunter_ticks_last_quarter`, `eval.prey_summer_min`, `eval.style_separation`,
  `eval.basin_pop_cv` and `eval.predator_share_cv` stay at 0.3 to 1 relative at 64 seeds. The trends
  (`eval.deliberate_food_trend`, `eval.skill_trend`, `eval.pred_prey_lag_corr`) and `eval.herd_gap_crossings`,
  `eval.winter_shelter_distance` stay above the grid. As with the terminal hunter window (E277), the spread is between
  worlds, which more ticks inside a world do not remove.
- **Between-world averages narrow, by one grid step.** At 64 seeds on floor on: `eval.basin_family_effective` and
  `eval.basin_lineage_effective` 0.15 (both already verified on E305 at 200000 ticks), `eval.winter_pop_ratio` 0.1
  (verified on E305), and four still unverified on E305 that would reach the 0.20 bar: `eval.population_mean` (0.3 to
  0.2), `eval.herd_season_shift` (0.2 to 0.15), `eval.basin_families` (0.3 on E305, not measured at 64 on E279, to 0.2) and `eval.winter_basin_density`
  (0.5 to 0.2). Floor off, only `eval.herd_season_shift` and `eval.winter_pop_ratio` gain.
- **The cost.** A long-window metric is read only on 600000-tick reports, so every plan judged on it runs three times
  the ticks per arm. Four metrics that pass only at 64 seeds, and only on floor on for three of them, do not pay that
  for the plans that judge on 200000 ticks today.

## Decision

The long-window family is not built (metric-noise.md, Decisions). A plan that already runs 600000 ticks may add the
annual twin of one of the four above, with its own power read. The candidates stay listed in the Phase 2 table with
this screen as their read.
