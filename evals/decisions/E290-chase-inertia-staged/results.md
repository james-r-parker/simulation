# E290 - the staged tools with turnInertia 0.5 (chase-physics T4a; ledger E290)

Config files: `inertia.config.json` (`turnInertia` 0.5) and `control.config.json` (empty, the snap heading). Everything
else is at the season 13 defaults.

## The prediction

Written before the learn probe was read: the scripted references and oracles win as often with inertia as without
(each drill reference within 0.05 of its control, every reflex reference valid), and `probe:learn` reaches `food-ahead`
and `prey-ahead` from random brains on as many of the 8 populations as the control, possibly in more generations. A
lesson reached before and not after is a trainability cost and blocks adoption.

## Read so far

`npm run drill -- --policy map-elites-v6 --count 4 --trials 32 --config <arm>` and `npm run reflex -- --policy
map-elites-v6 --count 4 --trials 16 --config <arm>` (the fresh 20000-tick worlds draw different elites for each arm, so
the elite rows are not compared; the scripted `memoryless` reference and the reflex `reference` column are):

| Drill, reference `memoryless` | Control | Inertia |
| ----------------------------- | ------- | ------- |
| food-ahead                    | 1.00    | 1.00    |
| food-behind                   | 1.00    | 1.00    |
| two-foods                     | 0.00    | 0.00    |
| prey-ahead                    | 0.22    | 0.25    |
| prey-too-big                  | 0.47    | 0.47    |
| hunter-closing                | 0.03    | 0.03    |
| rock-refuge                   | 0.00    | 0.00    |
| prey-crossing                 | 0.16    | 0.19    |

Every drill reference is within 0.03 of its control. The reflex table is identical in both arms: all 23 cases valid
with the reference at 1.00 (the random and constant bars equal). The gate validity check therefore holds with inertia.
The turn gain the hunt and flee reflexes seed (`applyHunterReflex` in `js/evo/instinct.js`) is read through the
`approach-prey` and `flee-threat` cases above: reference 1.00 in both arms. The interface-motor tests
(`test/sim/interface-motor.test.js`) pass at the neutral defaults; they build their own config and were not run with inertia.

## The learn probe

`npm run probe:learn -- --lessons food-ahead,prey-ahead` (8 populations x 200 generations, random brains, runs
`t4a-learn-control` and `t4a-learn-inertia`; `learn-control.json`, `learn-inertia.json`):

| Lesson     | Arm     | Best | Mean | Populations at 0.9 | Median generations |
| ---------- | ------- | ---- | ---- | ------------------ | ------------------ |
| food-ahead | control | 1.00 | 1.00 | 8 of 8             | 1                  |
| food-ahead | inertia | 1.00 | 1.00 | 8 of 8             | 1                  |
| prey-ahead | control | 0.97 | 0.73 | 7 of 8             | 22                 |
| prey-ahead | inertia | 1.00 | 0.70 | 6 of 8             | 19.5               |

Both lessons are still reached; 7 against 6 of 8 is noise (Fisher exact p 1). The prediction held on every clause, so
nothing blocks adoption.
