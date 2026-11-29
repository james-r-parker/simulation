# E284 - how a hunter searches: prey in sight and ground covered

32 seeds x 200000 ticks, `map-elites-v6`, the defaults, floor on: `defaults-floor-on.json` beside this file. The detector is
`js/evo/scene-search.js`.

Hunters catch about 1.37 times per 1000 hunter-ticks and 0.48 of them never kill (E280's report). The user's guess is that
hunters are very often out of sight of prey and do not travel far. Nothing measured either part; this run reads both, with the
forager's path as the baseline.

## The prediction

Written before the run (coordinator):

- the hunter prey-view share is between 0.25 and 0.55;
- the gap between sightings has a median under 200 ticks;
- the hunter's path per 1000 ticks is at least 0.8 times the forager's;
- the hunter's net range per 1000 ticks is at least 0.5 times its own path.

The user's guess holds if the view share is under 0.2, or the gap median is over 300 ticks, or the hunter's range per 1000
ticks is under half the forager's.

## Results

Batch code at `961f1a1e` (the detector commit); the same defaults as E280. Seed readings per metric, summarised by script over all
32 seeds (every metric live on every seed).

| Metric                               | min   | p10   | p25   | median | p75   | p90   | max   |
| ------------------------------------ | ----- | ----- | ----- | ------ | ----- | ----- | ----- |
| `eval.hunter_prey_view_share`        | 0.160 | 0.252 | 0.357 | 0.415  | 0.484 | 0.541 | 0.635 |
| `eval.hunter_prey_gap_p50` (ticks)   | 1.5   | 1.5   | 1.5   | 1.5    | 1.5   | 2.5   | 2.5   |
| `eval.hunter_prey_gap_p90` (ticks)   | 6.5   | 6.5   | 7.5   | 7.5    | 8.5   | 9.5   | 10.5  |
| `eval.hunter_travel_per_1k` (px)     | 1265  | 2143  | 2432  | 2730   | 3260  | 3415  | 3765  |
| `eval.hunter_range_per_1k` (px)      | 475   | 579   | 668   | 780    | 855   | 924   | 1015  |
| `eval.forager_travel_per_1k` (px)    | 1105  | 1450  | 1538  | 1660   | 1793  | 2158  | 2565  |
| `eval.forager_range_per_1k` (px)     | 345   | 385   | 403   | 435    | 468   | 495   | 545   |
| `eval.hunter_catches_per_1k_settled` | 0.738 | 0.802 | 1.161 | 1.440  | 1.603 | 1.685 | 2.056 |

Per-seed ratios (median, p10 to p90): hunter over forager travel 1.69 (1.19 to 2.11); hunter over forager range 1.78 (1.34 to
2.04); hunter range over hunter travel 0.28 (0.25 to 0.32); forager range over forager travel 0.26 (0.21 to 0.31). Seeds with a view
share under 0.2: 3 of 32; seeds with a gap median over 300: 0; seeds with a view share in 0.25 to 0.55: 25 of 32.

Bins: the gap histogram is 1 tick wide (a median of 1.5 is the bin of a 1 tick gap), the path and range histograms 10 px wide, so a
reading is within half a bin of the exact median.

## Verdict

- Prediction, view share in 0.25 to 0.55: held (median 0.415).
- Prediction, gap median under 200 ticks: held, by a wide margin (1.5 ticks).
- Prediction, hunter travel at least 0.8 times the forager's: held (1.69 times).
- Prediction, hunter range at least 0.5 times its travel: falsified (0.28). A hunter walks about 2700 px per 1000 ticks and ends
  about 780 px from where it began; a forager does the same at 0.26.
- The user's guess did not hold on any of its three tests: view share is not under 0.2 (3 of 32 seeds), the gap median is not over
  300 ticks, and the hunter's range per 1000 ticks is 1.78 times the forager's, not under half. Hunters see prey on 42 percent of
  their ticks and cover more ground than foragers.

Caveat on the gap: a sighting here is any ray with a prey hit on a tick, so one ray flickering on and off ends a sighting for a tick.
The median gap of 1.5 ticks and the p90 of 7.5 mostly measure that flicker, not the long unseen stretches: 58 percent of hunter ticks
have no prey in view, and those are mostly in runs the count-weighted gap does not weight. Read the view share, not the gap, for how
often a hunter is blind. A time-weighted gap (the median run length a blind tick sits in) would separate the two.

## Outcome to task

0. **Detector.** `test/evo/scene-search.test.js` pins the view share, the gaps on a known sighting pattern, and travel and range
   against a naive reference (a held-still hunter reads 0, a straight mover reads travel = range, a circler reads a low range).
1. **Observation.** A hunter has prey on a ray on 41.5 percent of its ticks, travels 2730 px per 1000 ticks (1.7 times a forager)
   and ends 780 px from its start (0.28 of its path, as a forager's 0.26). Hunters catch 1.44 per 1000 hunter-ticks.
2. **Theory.** Hunters are not short on sight or on ground covered; the catch rate is lost in what happens once prey is in view
   (E280's chase shares: 0.24 of chases end in a catch, 0.41 are given up, 0.35 the prey escapes). In nature a predator's success
   per attack is low (lions about a quarter, wolves under a fifth) while search is not the limit; the gap to the sim's 0.24 is
   not a search gap. A fixture falsifies it if a hunter given prey always in view still catches at the same rate.
3. **Principle check.** A detector, never fitness; no input or reward is added.
4. **Task.** None for search. The open reading is the time-weighted gap, a follow-up detector change if the sight question is
   pursued; the catch rate is handled by the chase plans ([senses-and-motor.md](../../../docs/designs/senses-and-motor.md),
   `E-SM-4` range arms).
