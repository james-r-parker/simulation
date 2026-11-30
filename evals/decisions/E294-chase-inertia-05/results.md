# E294 - keep rule, turnInertia 0.5 against 0.25 (chase-physics T7f, E-CP-7)

64 matched seeds x 200000 ticks, floor on, `map-elites-v6`, both arms on one sha: `control025.json` (the default,
`turnInertia` 0.25) and `inertia05.json` (`inertia05.config.json`, 0.5). Compared with
`npm run eval:compare -- control025.json inertia05.json --keep-rule --allow-config-diff turnInertia`; full output in
`compare.txt`.

## The prediction

Written before the run (chase-physics.md, Experiments, E-CP-7): no guard reads WORSE; jitter falls from about 0.175 to
0.11 to 0.15; hunter catches per 1,000 inside their interval.

The first clause failed: the keep rule reads **WORSE**. Jitter and hunter catches held.

## Reading

| Reading                      | 0.25   | 0.5    | Interval of the difference | Verdict         |
| ---------------------------- | ------ | ------ | -------------------------- | --------------- |
| `eval.chase_turn_jitter`     | 0.1754 | 0.127  | -0.0551 to -0.0416         | better (-27.6%) |
| `eval.chase_catch_share`     | 0.2429 | 0.2451 | -0.0114 to 0.0160          | -               |
| `eval.chase_escape_share`    | 0.3535 | 0.3476 | -0.0213 to 0.0114          | -               |
| `eval.hunt_abort_rate`       | 0.3987 | 0.4026 | -0.0068 to 0.0156          | -               |
| `eval.hunter_catches_per_1k` | 1.288  | 1.299  | -0.124 to 0.146            | no-difference   |
| `eval.pursuit_kill_share`    | 0.6379 | 0.6018 | -0.0564 to -0.0154         | worse (-5.7%)   |
| `eval.median_lifespan`       | 3409   | 3385   | -143 to 99                 | no-difference   |

Guards:

- hunters alive: no harm (13 seeds harmed against 10 recovered, p 0.678).
- **seeds under 80: WORSE** (9 seeds harmed against 1 recovered, exact p 0.0215; 17 of 64 seeds end under 80 agents at 0.5
  against 9 of 64 at 0.25).
- held 100: no harm (6 against 5).
- `eval.hunter_catches_per_1k_settled`: no harm (+0.0166, interval -0.134 to 0.162).

## Verdict

`turnInertia` 0.5 is not adopted: the keep rule reads WORSE on the under-80 guard against the live 0.25. The chase
metrics do not move apart from jitter (better) and `eval.pursuit_kill_share` (worse, -5.7%), while more worlds end
small. 0.25 stays the default.

## The tools at 0.5

None blocked 0.5. No oracle or reference bar moves (E-CP-8, ledger E293). Every agreement cell of T7e reads no drift at
an explicit 0.5. D8 (`steeredFleer` against `foodSeeker`, seeds 1 to 6) and the scout premise of
`test/evo/drill-role-living.test.js` passed with an explicit 0.5 case added (9 of 9 tests); those cases are not
committed, since 0.5 is not adopted.
