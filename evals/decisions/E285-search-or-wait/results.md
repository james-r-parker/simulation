# E285 - search or wait: where and how a hunter's blind stretch ends

32 seeds x 200000 ticks, `map-elites-v6`, the defaults, floor on: `defaults-floor-on.json` beside this file, the same run as E284
(same seeds and config) with the find detector added (`js/evo/scene-search-find.js`).

E284 found hunters blind on most ticks, in long stretches, while walking 1.7 times a forager's path. It could not say whether a
long stretch is search (the hunter moves until it meets prey) or waiting (prey walks into a still hunter). This run reads the
ending of every blind stretch of 100 ticks or more.

## The prediction

Written before the run (coordinator):

- Hunters find prey mostly by moving: `eval.hunter_find_by_moving_share` above 0.6.
- Finds happen nearer food patches than hunters usually are: `eval.hunter_find_patch_distance` below the baseline
  `eval.hunter_patch_distance`.

A reading that says hunters sit and wait is a moving share under 0.4.

## Results

32 seeds x 200000 ticks, the same seeds and config as E284; the run finished with exit 0 (8 workers, the machine was loaded).
Every E284 reading is identical (view share median 0.415, blind stretch p50 633, long share 0.472, travel 2730), as the detector
only reads. Per-seed summary by script over all 32 seeds (every metric live on every seed; medians are the mean of the middle
two):

| Metric                                 | min   | p10   | median | p90   | max   | seeds |
| -------------------------------------- | ----- | ----- | ------ | ----- | ----- | ----- |
| `eval.hunter_find_by_moving_share`     | 0.331 | 0.338 | 0.405  | 0.527 | 0.664 | 32    |
| `eval.hunter_find_patch_distance` px   | 513   | 588   | 788    | 938   | 1038  | 32    |
| `eval.hunter_patch_distance` px        | 413   | 513   | 750    | 888   | 938   | 32    |
| `eval.hunter_find_prey_in_patch_share` | 0.131 | 0.178 | 0.259  | 0.373 | 0.524 | 32    |
| `eval.prey_in_patch_share` (control)   | 0.263 | 0.334 | 0.386  | 0.473 | 0.530 | 32    |

Per-seed counts: moving share above 0.6 on 1 of 32 seeds, under 0.4 on 14 of 32 (0.331 to 0.664 overall: no seed is far from
0.4). The find distance is below the hunter's baseline on 7 of 32 seeds; find over baseline per seed has median 1.06 (p10 0.85,
p90 1.26). The patch distances are 25 px bins, so a reading is within 12.5 px of the exact median.

Method notes. The sim stores no hit identity for a ray, so the sighted prey is the nearest alive body the hunter could bite
(`couldBite`) within its vision range, from any angle; where it is not the body on the ray, the moving share reads another body's
displacement. A tie (hunter and prey both still) counts as the hunter not moving farther, which reads against "by moving". The
baseline samples every alive hunter every tenth tick, not every tick (a random-time sample, a tenth of the cost).

## Verdict

- Prediction, moving share above 0.6: falsified (median 0.405; 1 of 32 seeds above 0.6).
- Prediction, finds nearer patches than hunters usually are: falsified (find median 788 px against a 750 px baseline; finds are
  farther on 25 of 32 seeds).
- The waiting reading (moving share under 0.4) is not met either: the median is 0.405 and 14 of 32 seeds are under 0.4.
- Reading: neither pure search nor pure waiting. A long blind stretch ends with the prey having moved farther than the hunter in
  about 6 endings in 10, and the hunter farther in about 4 in 10. The sighted prey is in a patch on 0.26 of finds against 0.39
  of all prey ticks (the control), and the hunter is not nearer a patch at the find than usual, so hunters are not ambushing at
  patches either. Prey comes into view on the move, away from patches: closing is shared, and the hunter's 1.7 times
  forager path (E284) is not what ends most stretches.

## Outcome to task

0. **Detector.** `js/evo/scene-search-find.js` (called from `scene-search.js` at the end of a blind stretch of 100 ticks or
   more) reads who moved over 50 ticks, the patch distance at the ending against a baseline, and whether the sighted prey is in
   a patch; `test/evo/scene-search-find.test.js` plants a still hunter with walking prey (share 0), a walking hunter with still
   prey (share 1), a hand-built patch layout against a naive distance, the baseline cadence and the sighted prey's choice.
1. **Observation.** Moving share median 0.405 (0.331 to 0.664); find patch distance 788 px against a 750 px baseline; prey in a
   patch on 0.259 of finds against 0.386 of prey samples.
2. **Theory.** Predators find prey by searching (a cruising or quartering search covers ground), by ambush at waterholes, kills
   and food patches where prey comes to them, and by following scent and calls. The evidence here fits none cleanly: hunters
   neither wait at patches (not nearer, prey not in patches) nor mostly close on still prey. Most endings are a prey crossing
   into view from the side or from far, with the hunter's part smaller. A hunter's range per path of 0.28 (E284) says it wanders
   rather than quarters; a hunter that held a heading, or that sensed where prey lies, would end more stretches by its own move.
   Falsifiable by the sighted-prey caveat: if the nearest biteable body is often not the ray's, the 0.405 is noisy, and a reading
   that takes the hit from the ray (a sim change to store the hit slot) would move it.
3. **Principle check.** A detector, never fitness; no input, reward or scripted search is added ([principles.md](../../../docs/principles.md)).
   A brain input (a prey scent or a last-seen-prey bearing) would need a scene metric to move it: this reading's moving share and
   `eval.hunter_blind_stretch_p50` are the ones.
4. **Prediction.** Falsified on both parts (moving share 0.405, not above 0.6; find distance 788 px above its baseline 750, not
   below). The waiting reading (under 0.4) is also not met.
5. **Task rows.** R4 for T14 in [senses-and-motor.md](../../../docs/designs/senses-and-motor.md): store the ray's hit slot in the
   sim (or the detector's own gather) so the sighted prey is the ray's body, then re-read the moving share; if it stays near
   0.4, the next candidate is a hunter-side innate prey-scent or last-seen-prey term in `applyInstinct` on a switch (judged by
   the keep rule on 64 seeds, moved by the blind-stretch p50), not a scripted search. R5: read the same endings by prey kind and
   by whether the prey was running (a sprint), to see whether prey is arriving fast or the hunter closing slowly.
