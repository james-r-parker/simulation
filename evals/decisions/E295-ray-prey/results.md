# E295 - the find endings read from the ray's own prey (senses-and-motor R4, R5, E-SM-7)

32 seeds x 200000 ticks, the defaults, `map-elites-v6`, floor on, the same seeds as E285
(`npm run eval -- --seeds 32 --ticks 200000 --policy map-elites-v6 --workers 24 --out evals/decisions/E295-ray-prey/defaults.json`).
The sighted prey is now the body on the hunter's nearest prey ray (`rayHitSlot`), where E285 took the nearest body the
hunter could bite within vision from any angle.

## The prediction

Written before the run (senses-and-motor.md, E-SM-7): moving share between 0.33 and 0.5; sprint share under 0.25; the
scout's moving share the lowest of the four kinds.

Held on the moving share; falsified on the sprint share (0.581) and on the scout (0.417, the forager reads 0.400).

## Reading (median over seeds, then the range)

| Metric                                        | E285 (nearest body) | E295 (the ray's body) |
| --------------------------------------------- | ------------------- | --------------------- |
| `eval.hunter_find_by_moving_share`            | 0.405 (0.331-0.664) | 0.415 (0.250-0.579)   |
| `eval.hunter_find_by_moving_share.forager`    | -                   | 0.400 (31 seeds)      |
| `eval.hunter_find_by_moving_share.reproducer` | -                   | 0.416 (30 seeds)      |
| `eval.hunter_find_by_moving_share.scout`      | -                   | 0.417 (31 seeds)      |
| `eval.hunter_find_by_moving_share.defender`   | -                   | 0.436                 |
| `eval.hunter_find_prey_sprint_share`          | -                   | 0.581 (0.119-1)       |
| `eval.sprint_share.prey` (every prey tick)    | -                   | 0.173                 |
| `eval.flee_sprint_lift`                       | -                   | 0.961                 |
| `eval.hunter_find_patch_distance`             | 787.5               | 800                   |
| `eval.hunter_find_prey_in_patch_share`        | 0.259               | 0.271                 |
| `eval.hunter_blind_stretch_p50`               | 633                 | 691.5                 |

## Reading it

- The nearest-body guess did not bias E285: the ray's own body gives the same moving share, 0.415 against 0.405. Hunters
  find prey by moving on about 4 endings in 10, for every prey kind (0.400 to 0.436).
- Prey arrives fast: on 0.581 of finds the sighted prey is sprinting, against 0.173 of prey ticks in general, 3.4 times
  as often. A threat in view does not raise prey sprinting (flee lift 0.961), so the sprint is not flight from this
  hunter; a fast body sweeps more ground and crosses more hunters' views (encounter rate grows with relative speed).
- So the long blind stretch ends mostly because prey runs into view, and the hunter's own search contributes less than
  half. The R4 condition holds (the share stays near 0.4): the next row is a hunter-side term that keeps a hunter on prey
  it has lost from view, on a switch, judged by the keep rule.
