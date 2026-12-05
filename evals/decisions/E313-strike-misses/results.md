# E313 - the bite-cost row split: landed kicks, recoils and strike misses (fair-chase.md T7l)

`npm run diag:chase-losers -- --seeds <s> --ticks 200000 --config evals/screens/results/gorge-share/control.report.json --policy live --burn-in 10000 --json seed-<s>.json`
on the four E308 seeds (E307's control world), lives born at or after tick 10000. Each hunter tick's `ledgerBiteCost`
is split into the landed kick (a tick with a landed bite), recoils (`world.recoilEnergyLife`) and strike misses (the
rest); the empty-jaw share is the share of ticks with BITE held and nothing in the jaws. Bars as written in
fair-chase.md before the build. Per-seed output in `seed-<s>.txt` and `seed-<s>.json` (which also hold the E310 to E312
readings).

**Detector check.** On every seed the split adds back to the booked bite cost exactly, with no negative remainder
(313056: 275655.6; 337535: 8513.4; 612370: 144438.0; 446985: 376665.5).

| Seed   | A6-miss (recoil + miss) | A6-hold (empty-jaw ticks) | A6-explains (share of net gap) |
| ------ | ----------------------- | ------------------------- | ------------------------------ |
| 313056 | 1.08, refused           | 1.20, refused             | 0.04, refused                  |
| 337535 | no data                 | no data                   | no data                        |
| 612370 | 1.14, refused           | 0.94, refused             | 0.18, refused                  |
| 446985 | 1.76, holds             | 1.51, holds               | 0.88, holds                    |
| pooled | 1.60, holds             | 1.47, refused             | 0.47, refused                  |

Pooled per 100 ticks of life (landed kick / recoil / strike miss; empty-jaw share; recoils; net from the E311 ledger):

| Age       | Starved (553 lives)                  | Lived (82 lives)                       |
| --------- | ------------------------------------ | -------------------------------------- |
| 0-500     | 15.7 / 57.7 / 66.0; 0.66; 2.88; +7.1 | 13.3 / 31.5 / 51.0; 0.51; 1.57; +107.8 |
| 500-1000  | 12.6 / 33.2 / 65.0; 0.65; 1.66; +6.1 | 12.2 / 13.5 / 41.8; 0.42; 0.68; +90.3  |
| 1000-2000 | 7.6 / 30.1 / 60.5; 0.61; 1.50; -30.6 | 6.4 / 19.9 / 36.7; 0.37; 1.00; +24.3   |
| 2000-3000 | 5.0 / 20.9 / 62.7; 0.63; 1.05; -71.3 | 4.6 / 13.7 / 34.2; 0.34; 0.68; +22.7   |

- **A6-miss holds pooled** (1.60) but on one seed of three. **A6-hold** (1.47) and **A6-explains** (0.47) fall just
  under their bars pooled and hold on the same single seed. All three pooled figures lean on seed 446985, which has most
  of the lives.
- Landed kicks are about a tenth of the row in both groups; recoils and strike misses are the rest.
- **Survivors miss too.** They hold BITE with nothing in the jaws on 0.34 to 0.51 of their ticks and pay 46 to 83 per
  100 ticks in recoils and misses, more than they spend on movement (E311). The miss is a cost of the whole hunter
  population, larger in the starved hunters by about a half.
- The starved hunters' extra recoil and miss spend is 0.47 of their net gap to the survivors; the rest is lower income
  (E311).
