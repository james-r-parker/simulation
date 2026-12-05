# E310 - starved hunters against same-age survivors (fair-chase.md T7i)

`npm run diag:chase-losers -- --seeds <s> --ticks 200000 --config evals/screens/results/gorge-share/control.report.json --policy live --burn-in 10000 --json seed-<s>.json`
on the four E308 seeds (E307's control world). "Starved" lives die of starvation; "lived" lives reach `juvenileTicks`
(3000). Chases opened before age 3000 and after burn-in, binned by age at the opening. Bars as written in fair-chase.md
before the build. Per-seed output in `seed-<s>.txt` and `seed-<s>.json`.

| Seed   | Starved lives | Lived | A3-catch: starved caught against expected | A3-exposure: starved against world |
| ------ | ------------- | ----- | ----------------------------------------- | ---------------------------------- |
| 313056 | 161           | 15    | 149 against 196.5 (0.76), refused         | 0.11 against 0.13, refused         |
| 337535 | 13            | 0     | no data (no lived hunter)                 | 0.19 against 0.13, refused         |
| 612370 | 104           | 5     | 160 against 161.9 (0.99), refused         | 0.23 against 0.28, refused         |
| 446985 | 276           | 62    | 328 against 416.4 (0.79), refused         | 0.09 against 0.09, refused         |
| pooled | 554           | 82    | 640 against 784.6 (0.82), refused         | 0.123 against 0.120, refused       |

Pooled by age at the opening (chases; catch / escape / give-up share; mean chase ticks):

| Age       | Starved                                     | Lived                                       |
| --------- | ------------------------------------------- | ------------------------------------------- |
| 0-500     | 1378; 0.25 / 0.33 / 0.42; 54.7              | 263; 0.29 / 0.31 / 0.40; 50.5               |
| 500-1000  | 718; 0.22 / 0.33 / 0.45; 63.2               | 179; 0.31 / 0.26 / 0.44; 57.5               |
| 1000-2000 | 544; 0.22 / 0.31 / 0.47; 65.9               | 236; 0.24 / 0.33 / 0.43; 65.6               |
| 2000-3000 | 92; 0.10 / 0.35 / 0.55; 70.7                | 196; 0.32 / 0.26 / 0.42; 64.3               |
| all       | 2732; 0.234; 4.93 chases, 1.16 kills a life | 874; 0.287; 10.66 chases, 3.06 kills a life |

- **A3-catch refused.** A starved hunter catches 0.82 of what a survivor of its age catches, above the two-thirds bar,
  and refused on every seed with data. Over its life it catches 0.23 of its chases; E308's 0.13 was its last 500 ticks.
- **A3-exposure refused.** A starved hunter's last 500 ticks hold idle sightings at the world's share (0.123 against
  0.120). The world's 128266 idle-sighting ticks match E309's chance count exactly, a check on both diagnostics.

Starved hunters are slightly worse catchers, meet prey as often, and kill 1.16 times in a life. The calculator puts
`predator:living`'s break-even at a 0.317 catch share; the survivors catch 0.287 and the starved 0.234, both under it.
