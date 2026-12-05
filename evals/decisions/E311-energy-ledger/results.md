# E311 - the energy ledger of starved hunters against same-age survivors (fair-chase.md T7j)

`npm run diag:chase-losers -- --seeds <s> --ticks 200000 --config evals/screens/results/gorge-share/control.report.json --policy live --burn-in 10000 --json seed-<s>.json`
on the four E308 seeds (E307's control world). The sim's hunter ledger (`world.ledgerKillEnergy`, `ledgerBiteGain`,
`ledgerCarcass`, `ledgerStanding`, `ledgerMove`, `ledgerSprint`, `ledgerBiteCost`) is read at ages 500, 1000, 2000 and
3000 and at death, for lives born at or after tick 10000. Herd meals are not in income (no per-slot herd ledger). Bars
as written in fair-chase.md before the build. Per-seed output in `seed-<s>.txt` and `seed-<s>.json` (which also hold the
E310 readings, unchanged).

| Seed   | Starved / lived | A4-income     | A4-burn       | A4-start: birth energy         |
| ------ | --------------- | ------------- | ------------- | ------------------------------ |
| 313056 | 161 / 15        | 0.39, holds   | 1.01, refused | 943 against 1787 (0.53), holds |
| 337535 | 13 / 0          | no data       | no data       | no data                        |
| 612370 | 104 / 5         | 0.66, holds   | 1.12, refused | 662 against 1191 (0.56), holds |
| 446985 | 275 / 62        | 1.08, refused | 1.67, holds   | 878 against 1452 (0.60), holds |
| pooled | 553 / 82        | 0.79, refused | 1.48, holds   | 848 against 1497 (0.57), holds |

Pooled per 100 ticks of life (income kill / bite / carcass; spend standing / move / sprint / bite cost; net; bite gain
less bite cost):

| Age       | Starved                                                    | Lived                                                       |
| --------- | ---------------------------------------------------------- | ----------------------------------------------------------- |
| 0-500     | 33.2 / 122.2 / 27.4; 1.4 / 34.1 / 0.6 / 139.8; +7.1; -17.5 | 39.6 / 152.8 / 43.2; 1.4 / 29.8 / 0.7 / 96.0; +107.8; +56.8 |
| 500-1000  | 23.6 / 99.4 / 20.5; 1.7 / 24.6 / 0.3 / 110.8; +6.1; -11.4  | 24.4 / 119.6 / 30.8; 1.6 / 15.2 / 0.2 / 67.4; +90.3; +52.2  |
| 1000-2000 | 15.5 / 60.0 / 13.6; 2.0 / 19.4 / 0.1 / 98.2; -30.6; -38.2  | 13.0 / 75.8 / 12.0; 1.9 / 11.6 / 0.0 / 63.0; +24.3; +12.8   |
| 2000-3000 | 5.0 / 27.8 / 3.9; 2.1 / 17.3 / 0.1 / 88.6; -71.3; -60.8    | 12.9 / 59.5 / 16.8; 2.4 / 11.5 / 0.0 / 52.5; +22.7; +7.0    |

Birth sources: starved 464 hunter splits, 74 spec flips, 13 floor, 2 hunter matings; lived 75 hunter splits, 4 spec
flips, 2 floor, 1 hunter mating.

- **A4-income refused pooled** (0.79), though it holds on two of the three seeds with survivors. The pooled figure leans
  on seed 446985, which has most of the lives.
- **A4-burn holds pooled** (1.48), on one seed of three (446985, 1.67); the other two read 1.01 and 1.12.
- **A4-start holds** pooled (0.57) and on all three seeds with survivors: starved hunters are born with about 57% of
  a survivor's energy.

The bite cost is the largest spend in both groups, far above the standing cost. A starved hunter pays more in bite kicks
than its bites take from prey at every age (-17.5 per 100 ticks at 0-500, -60.8 at 2000-3000); a survivor's bites pay
(+56.8 to +7.0). A bite's kick (`kickOf` in `js/sim/feeding.js`) scales with the victim's size over the biter's and with
the victim's fullness, so a hunter born small pays more for every bite on the same prey.

**Correction (E312).** The bite-cost column is `ledgerBiteCost`, which books recoils and strike misses as well as the
kicks of landed bites. E312 found a landed bite's kick about a tenth of its gain, so the bite cost above bite gain here
is mostly recoils and strike misses, not kicks; the last paragraph's reading of it as kicks is wrong.
