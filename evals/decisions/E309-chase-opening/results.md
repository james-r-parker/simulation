# E309 - chase opening per sighting, by energy and sprint store (fair-chase.md T7h)

`npm run diag:chase-opening -- --seeds <s> --ticks 200000 --config evals/screens/results/gorge-share/control.report.json --policy live --burn-in 10000 --json seed-<s>.json`
on the four E308 seeds (E307's control world). A chance tick is a live hunter tick after burn-in that is not in a chase and
has prey on a ray; the rate is chases opened per 100 chance ticks. Energy bins are energy over `initialEnergy` (800):
under 0.25, 0.5 and 1, and above. Bars as written in fair-chase.md before the run. Per-seed output in `seed-<s>.txt`
and `seed-<s>.json`.

| Seed   | A2-energy: low against top half | A2-store: under 0.25 against 0.75+ | A2-brain: starved against expected | Verdicts    |
| ------ | ------------------------------- | ---------------------------------- | ---------------------------------- | ----------- |
| 313056 | 3.55 against 4.23               | 4.08 against 4.21                  | 227 against 293.1 (0.77)           | all refused |
| 337535 | 4.32 against 5.99               | 5.43 against 4.21                  | 28 against 26.8 (1.05)             | all refused |
| 612370 | 2.60 against 2.88               | 3.82 against 2.81                  | 239 against 252.7 (0.95)           | all refused |
| 446985 | 3.80 against 4.12               | 3.59 against 4.86                  | 452 against 494.8 (0.91)           | all refused |
| pooled | 3.38 against 3.86 (0.88)        | 3.78 against 3.55 (1.06)           | 946 against 1066.2 (0.89)          | all refused |

Pooled rates per 100 chance ticks:

| Bin | World energy   | World store   | Starved energy | Starved store |
| --- | -------------- | ------------- | -------------- | ------------- |
| q0  | 11597 at 3.38  | 51610 at 3.78 | 9545 at 3.06   | 9047 at 3.66  |
| q1  | 15031 at 3.83  | 12141 at 4.20 | 7929 at 3.12   | 3173 at 3.72  |
| q2  | 22920 at 4.06  | 14657 at 4.50 | 5652 at 3.66   | 3377 at 3.17  |
| q3  | 78718 at 3.80  | 49858 at 3.55 | 5633 at 3.55   | 13162 at 2.96 |
| all | 128266 at 3.81 |               | 28759 at 3.29  |               |

- **A2-energy refused.** The opening rate barely moves with energy (3.38 at the bottom against 3.86 over the top half).
  It neither falls with hunger as A2 needs, nor rises as a hungry mantis's would.
- **A2-store refused.** A hunter with an empty store opens at the rate of one with a full store (3.78 against 3.55).
- **A2-brain refused.** A starved hunter opens at 0.89 of the world's rate in the same bins, far above the 0.5 bar, and
  between 0.77 and 1.05 on every seed.

A starving hunter does not stop chasing prey it sees. Its last 500 ticks hold about 28759 idle chance ticks over the
627 starved hunters of E308, about 46 each (0.09 of the window), against prey in view 0.35 of the window: about three
quarters of its sightings fall inside a chase it is already running, and E308 found 0.87 of those chases lost. The
starved hunter spends its sightings on chases it loses.
