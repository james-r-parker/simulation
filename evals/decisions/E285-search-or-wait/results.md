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

Pending the run.
