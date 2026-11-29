# E284 - how a hunter searches: prey in sight and ground covered

32 seeds x 200000 ticks, `map-elites-v6`, the defaults, floor on: `defaults-floor-on.json` beside this file. The detector is
`js/evo/scene-search.js`.

Hunters catch about 1.37 times per 1000 hunter-ticks and 0.48 of them never kill (E280's report). The user's guess is that
hunters are very often out of sight of prey and do not travel far. Nothing measured either part; this run reads both, with the
forager's path as the baseline.

## The prediction

Written before the run (coordinator):

- the hunter prey-view share is between 0.25 and 0.55;
- the gap between sightings has a median under 200 ticks (written for the count-weighted gap of the first build; see Results);
- the hunter's path per 1000 ticks is at least 0.8 times the forager's;
- the hunter's net range per 1000 ticks is at least 0.5 times its own path.

The user's guess holds if the view share is under 0.2, or the gap median is over 300 ticks, or the hunter's range per 1000
ticks is under half the forager's.

## Results

Two runs of the same 32 seeds and config. The first (batch code `961f1a1e`) counted blind gaps one each; one-tick ray flicker made
its gap median 1.5 ticks (p90 7.5), which cannot say whether the 58 percent of hunter ticks with no prey in view sit in long
stretches. The detector was changed (`1b3061a8`) so each blind tick reads the length of the blind stretch it sits in
(time-weighted), the metrics renamed `eval.hunter_blind_stretch_p50` and `_p90`, and `eval.hunter_blind_long_share` added; the
run was repeated. Every other reading is identical in both runs (the sim is deterministic and the detector reads only); the stretch histogram was then resized (below).
Stretches still open at a hunter's death, a slot free, a change of group or the end of the run are closed there, not dropped
(dropping them would bias long stretches out). A stretch before a hunter's first sighting counts from the tick it is tracked.

Final readings, per seed, summarised by script over all 32 seeds (every metric live on every seed); the report is
`defaults-floor-on.json`.

| Metric                                  | min   | p10   | p25   | median | p75    | p90    | max    |
| --------------------------------------- | ----- | ----- | ----- | ------ | ------ | ------ | ------ |
| `eval.hunter_prey_view_share`           | 0.160 | 0.252 | 0.357 | 0.415  | 0.484  | 0.541  | 0.635  |
| `eval.hunter_blind_stretch_p50` (ticks) | 230.5 | 443.6 | 500.8 | 633    | 1073.8 | 1668.6 | 3000.5 |
| `eval.hunter_blind_stretch_p90` (ticks) | 1425  | 1825  | 2175  | 3225   | 4700   | 6720   | 20475  |
| `eval.hunter_blind_long_share`          | 0.233 | 0.335 | 0.397 | 0.472  | 0.518  | 0.653  | 0.778  |
| `eval.hunter_travel_per_1k` (px)        | 1265  | 2143  | 2432  | 2730   | 3260   | 3415   | 3765   |
| `eval.hunter_range_per_1k` (px)         | 475   | 579   | 668   | 780    | 855    | 924    | 1015   |
| `eval.forager_travel_per_1k` (px)       | 1105  | 1450  | 1538  | 1660   | 1793   | 2158   | 2565   |
| `eval.forager_range_per_1k` (px)        | 345   | 385   | 403   | 435    | 468    | 495    | 545    |
| `eval.hunter_catches_per_1k_settled`    | 0.738 | 0.802 | 1.161 | 1.440  | 1.603  | 1.685  | 2.056  |

Per-seed ratios (median, p10 to p90): hunter over forager travel 1.69 (1.19 to 2.11); hunter over forager range 1.78 (1.34 to
2.04); hunter range over hunter travel 0.28 (0.25 to 0.32); forager range over forager travel 0.26 (0.21 to 0.31). Seeds with a
view share under 0.2: 3 of 32; with a blind-stretch median over 300 ticks: 30 of 32 (all 32 over 100); with a view share in 0.25
to 0.55: 25 of 32.

Bins: the stretch histogram is 1 tick wide below 1000 ticks and 50 ticks wide from there up to the run length (200000, from the
detector's `runTicks`), so nothing overflows (the first time-weighted run capped at 3000 and read 3000.5 on 18 of 32 seeds for
the p90; the rerun reads a median p90 of 3225, a 20475 maximum, and the p50 maximum moved from 3000.5 to 4075, nothing else
changed). A reading above 1000 is the centre of a 50 tick bin, within 25 ticks of the exact quantile; below 1000 the median is
exact to half a tick. The path and range histograms are 10 px wide, so a reading is within half a bin of the exact median.

## Verdict

- Prediction, view share in 0.25 to 0.55: held (median 0.415).
- Prediction, gap median under 200 ticks: held for the count-weighted gap it was written for (1.5 ticks), but that reading was
  flicker. The time-weighted reading is 633 ticks and the same prediction would have been falsified (30 of 32 seeds over 300).
- Prediction, hunter travel at least 0.8 times the forager's: held (1.69 times).
- Prediction, hunter range at least 0.5 times its travel: falsified (0.28), as the forager's is 0.26.
- The user's guess is half right. Held: the blind time is in long stretches. The median blind stretch a blind tick sits in is 633
  ticks and 47 percent of all hunter ticks (0.472, of the 58 percent that are blind) are inside a stretch of 100 ticks or more.
  Not held: the view share is not under 0.2 (3 of 32 seeds), and the hunter does travel far, 1.7 times a forager's path and 1.78
  times its range. Hunters see prey on 42 percent of their ticks, in few long blind stretches between sightings, while walking
  more ground than a forager.

## Outcome to task

0. **Detector.** `test/evo/scene-search.test.js` pins the view share, the time-weighted stretches (1, 1, 1 and 97 ticks read p50 97,
   where counting stretches reads 1), the long share against a naive reference, stretches closed at the end and at a death, and
   travel and range against a naive reference.
1. **Observation.** A hunter has prey on a ray on 41.5 percent of its ticks and spends 47 percent of its ticks in blind stretches
   of 100 or more (median stretch 633 ticks); it travels 2730 px per 1000 ticks (1.7 times a forager) and ends 780 px from its
   start (0.28 of its path, as a forager's 0.26). Hunters catch 1.44 per 1000 hunter-ticks.
2. **Theory.** Reach was already raised (Phase 5, E186: the predator's range is 400, the scout's), and the long blind stretches
   remain: hunters alternate long blind stretches with sightings and, while blind, cover ground (a path of 2730 px per 1000
   ticks) but wander (range 0.28 of the path). Whether a long stretch is search or waiting is not read yet. Real predators find
   prey by more than sight: scent trails, tracks and calls, and by ambush at waterholes, carcasses or food patches where prey
   comes to them, so a hunter that stays near a patch while blind may be waiting correctly. Falsifiable by the reading in task 4:
   if blind stretches end mostly by prey arriving near a patch, the stretch is waiting and search is not the loss. The catch step
   after a sighting also matters (E280 chase shares: 0.24 caught, 0.41 given up, 0.35 escaped).
3. **Principle check.** A detector, never fitness; no input or reward is added.
4. **Task.** One new reading, not built here (T13 row in [senses-and-motor.md](../../../docs/designs/senses-and-motor.md)): where a
   hunter is when a blind stretch ends, the distance to the nearest food patch or prey cluster, and whether the stretch ended by
   the hunter moving (its position changed by more than its body length over the last ticks) or by prey arriving. It tells search
   from waiting. No scripted search and no reward (principles.md); the readings stay detectors.
