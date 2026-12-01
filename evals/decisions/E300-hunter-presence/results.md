# E300 - why hunters catch less with the prey's last-seen-threat unit

A diagnosis of E299 (R7, `instinctLastSeenThreat` 1 against 0, 64 matched floor-on seeds x 200000). There is no new
eval: these are readings of E299's reports and a staged chase probe.

## Findings

1. **The catch headline is mostly a weighting effect.** `eval.hunter_catches_per_1k` fell 26.7%. Split at
   `BURN_IN_TICKS` (10000; hunter agent-ticks summed from the trace samples), the rates are:

    | Window         | Off: catches per 1k / hunter-ticks | On: catches per 1k / hunter-ticks |
    | -------------- | ---------------------------------- | --------------------------------- |
    | ticks 0 to 10k | 0.284 / 3.54M                      | 0.138 / 2.92M                     |
    | ticks 10k on   | 1.272 / 61.25M                     | 1.250 / 17.97M                    |

    After burn-in a hunter catches at the same rate, and `eval.hunter_catches_per_1k_settled` agrees (-9.4%,
    no-difference). The whole-run rate falls because the slow opening is a bigger share of far fewer hunter-ticks.

2. **Hunters are missing from half the run.** The share of trace samples from tick 10000 on with at least one hunter
   is 0.483 with the unit off and 0.252 with it on. 46 seeds lost more than 0.05 and 13 gained.
   Seeds with no hunter are 32 against 51 of 64 at tick 20000, and 30 against 54 at tick 50000.
   `eval.hunter_global_extinctions` rose 45.9%. R6 does not do this: E296 reads 0.490 against 0.483.

3. **The founder hunters lose the opening.** They catch half as much before tick 10000 (0.138 against 0.284), so more
   hunter lineages die out before they breed, and the floor brings hunters back only now and then.

4. **Not a one-on-one effect.** In staged chases of a newborn instinct hunter against a newborn instinct forager
   (`stageWorld`, randomWeights plus `applyInstinct` at the defaults, 600 ticks, 200 starts each), the forager is caught as often with the unit:

    - started 120 to 320 px apart: 37.0% off, 36.5% on;
    - started 250 to 500 px apart: 26.0% off, 23.0% on.

    The opening loss is a crowd effect: many prey that keep turning from every hunter they glimpse.

5. **The keep rule missed it.** Its `alive` guard reads hunters alive at the last tick only, where the floor has often
   restored them: 36 against 29 seeds, no harm. A guard on hunter presence through the run reads the loss at
   46 seeds against 13.

## Outcome to task

- A detector task: a keep-rule seed guard (or a verified metric) on hunter presence after burn-in, so an arm that
  leaves the world hunterless for most of the run reads harm whatever the last tick shows.
- R7 re-read under that guard: by these numbers it reads WORSE. Reverting `instinctLastSeenThreat` to 0 waits on the
  user.
