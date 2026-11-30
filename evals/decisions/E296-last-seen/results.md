# E296 - keep rule, the hunter's last-seen-prey unit (senses-and-motor R6, E-SM-8)

64 matched seeds x 200000 ticks, floor on, `map-elites-v6`, both arms on one sha: `control.json` (the defaults,
`instinctLastSeen` 0) and `lastseen.json` (`lastseen.config.json`, 1). Compared with
`npm run eval:compare -- control.json lastseen.json --keep-rule --allow-config-diff instinctLastSeen`; full output in
`compare.txt`.

## The prediction

Written before the run (senses-and-motor.md, E-SM-8): no guard reads WORSE; the moving share rises above 0.45; the
blind stretch p50 falls below 600; hunter catches per 1,000 inside their interval.

The guards and hunter catches held. The moving share and the blind stretch did not move, so the prediction failed on
the mechanism: the unit turns a hunter after lost prey in the staged test, but no reading of the world shows it.

## Reading

| Reading                            | Off    | On     | Interval of the difference | Verdict        |
| ---------------------------------- | ------ | ------ | -------------------------- | -------------- |
| `eval.hunter_find_by_moving_share` | 0.4373 | 0.4305 | -0.0383 to 0.0257          | -              |
| `eval.hunter_blind_stretch_p50`    | 917.9  | 986.6  | -151.6 to 261.3            | -              |
| `eval.hunter_catches_per_1k`       | 1.288  | 1.269  | -0.156 to 0.122            | no-difference  |
| `eval.chase_catch_share`           | 0.2429 | 0.2555 | -0.0062 to 0.0283          | -              |
| `eval.pursuit_kill_share`          | 0.6379 | 0.6478 | -0.0143 to 0.0341          | no-difference  |
| `eval.hunter_median_lifespan`      | 1117   | 1192   | -8.2 to 164.5              | -              |
| `eval.median_lifespan`             | 3409   | 3318   | -223.9 to 32.7             | no-difference  |
| `eval.diversity`                   | 0.0728 | 0.0631 | -0.0161 to -0.0025         | worse (-13.2%) |
| `eval.trait_spread`                | 0.0107 | 0.0090 | -0.0030 to -0.0004         | worse (-16.0%) |

Guards: hunters alive no harm (20 harmed against 12 recovered, p 0.215); seeds under 80 no harm (10 against 6, p
0.454); held no harm (5 against 0, p 0.0625); settled hunter catches no harm. Keep rule: no harm detected at 64 seeds.

## Floorless nursery worlds

After the run, the full suite with the new default found the scatter nursery fixture (`test/fixtures/nursery-scatter.json`,
40 agents, no floor) dead by the offer window. Run on 24 seeds an arm to `OFFER_FROM_TICK` + 1000: 1 of 24 worlds die out
with the unit off, 10 of 24 with it on. The keep rule runs floor on, so it cannot read this. Why the worlds die is not
read.

## Verdict

Adopted under the keep rule (AGENTS.md, "Keep what does no harm"), by the user's call after the nursery finding: the
keep rule reads no harm on 64 matched floor-on seeds, though its scene did not move. Diversity and trait spread are
lower, as a shared prior in every newborn hunter makes genomes more alike; neither is a guard. The nursery fixture holds
`instinctLastSeen` 0, since its test reads the offer window, not survival. R7 (the prey's mirror) may now be tried.
