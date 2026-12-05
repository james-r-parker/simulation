# E312 - landed bite kicks of starved hunters against same-age survivors (fair-chase.md T7k)

`npm run diag:chase-losers -- --seeds <s> --ticks 200000 --config evals/screens/results/gorge-share/control.report.json --policy live --burn-in 10000 --json seed-<s>.json`
on the four E308 seeds (E307's control world). Each landed bite by a hunter born at or after tick 10000 is read with
its factors from the end of the physics phase; its kick is rebuilt (`biteCost` x victim size / biter size x fullness
x victim `kickMultiplier`) and checked against the ledger's booked kick. Bars as written in fair-chase.md before the
build. Per-seed output in `seed-<s>.txt` and `seed-<s>.json` (which also hold the E310 and E311 readings).

**Detector check.** 7212 of 7790 single bites (0.926) rebuild the ledger kick within 1%; 578 mismatched, 110 ticks with
several bites by one hunter and 16 gains with no bite found are excluded and counted. By seed 0.922, 0.986, 0.939, 0.925.

| Seed   | Log-kick gap | A5-small (biter share) | A5-target (victim share) | A5-parent (childShare ratio) |
| ------ | ------------ | ---------------------- | ------------------------ | ---------------------------- |
| 313056 | 0.215        | 0.76, holds            | 0.24, refused            | 1.00, refused                |
| 337535 | -            | no data                | no data                  | no data (no survivor)        |
| 612370 | 0.012        | 0.45, refused          | 0.55, holds              | 1.00, refused                |
| 446985 | 0.266        | 0.25, refused          | 0.75, holds              | 1.00, refused                |
| pooled | 0.201        | 0.54, holds            | 0.46, refused            | 1.00, refused                |

Pooled term gaps (starved less lived, weighted by the starved hunters' bites per age bin): biter size (minus log)
0.108, victim size -0.002, fullness 0.003, kick multiplier 0.092, `biteCost` 0.000; they add to the log-kick gap 0.201.

Pooled per landed bite:

| Age       | Starved: bites; kick / gain; biter / victim size; kick multiplier | Lived: bites; kick / gain; biter / victim size; kick multiplier |
| --------- | ----------------------------------------------------------------- | --------------------------------------------------------------- |
| 0-500     | 2718; 11.07 / 112.1; 32.4 / 29.5; 1.34                            | 559; 8.42 / 124.6; 36.8 / 29.4; 1.21                            |
| 500-1000  | 1512; 11.17 / 108.9; 33.9 / 29.5; 1.42                            | 464; 9.75 / 112.9; 37.0 / 29.9; 1.33                            |
| 1000-2000 | 920; 11.55 / 114.7; 30.9 / 29.4; 1.36                             | 512; 9.18 / 126.8; 34.6 / 29.5; 1.19                            |
| 2000-3000 | 108; 15.07 / 96.8; 27.4 / 29.9; 1.51                              | 419; 8.29 / 131.9; 32.8 / 29.2; 1.11                            |

Births: starved 540, mothers' energy 1734, mothers' `childShare` 0.492; lived 80, mothers' energy 3105, `childShare`
0.491.

- **A5-small holds pooled** at 0.54 (bar 0.5) but on one seed of three. **A5-target refused pooled** (0.46), holds on
  two seeds of three; nearly all of its share is the victim's kick multiplier, not its size or fullness.
- **A5-parent refused**: the gene is the same; the starved hunters' mothers were poorer at the birth.
- **E311's bite cost was misread.** A landed bite's kick is about a tenth of its gain in both groups, so the bite cost
  above bite gain that E311 found for starved hunters cannot be landed kicks. `ledgerBiteCost` also books recoils
  (`recoil` in `js/sim/feeding.js`) and strike misses (`chargeStrikeMisses`); T7l splits it.
