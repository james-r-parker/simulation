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

To be filled after the run.
