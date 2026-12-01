# E301 - winning back hunter presence under R7

A 16-seed screen x 200000 ticks (`map-elites-v6`, floor on) against the defaults with R7 at 1 (`ctl.json`). A screen
is a lead, never a verdict: most metrics need 32 or 64 seeds for one.

| Arm    | Config                                                          |
| ------ | --------------------------------------------------------------- |
| `ctl`  | the defaults (`instinctLastSeenThreat` 1, `instinctLastSeen` 1) |
| `lt05` | `instinctLastSeenThreat` 0.5                                    |
| `ls2`  | `instinctLastSeen` 2                                            |
| `both` | both                                                            |

## Prediction

Written before the screen (senses-and-motor.md `E-SM-10`): the mean presence share rises from about 0.25 to 0.35 or
more with `lt05`, to 0.30 or more with `ls2`, and most with `both`; no arm cuts `eval.chase_shaken_share` below 0.65;
an arm that reaches 0.40 goes to the keep rule on 64 seeds.

## Result

| Arm    | Presence share | Seeds higher / lower (by 0.05) | Chase shaken share | Escape share | Hunter catches per 1k | Settled catches | Population mean |
| ------ | -------------- | ------------------------------ | ------------------ | ------------ | --------------------- | --------------- | --------------- |
| `ctl`  | 0.259          | -                              | 0.684              | 0.443        | 0.954                 | 1.264           | 173.7           |
| `lt05` | 0.377          | 10 / 3 (p 0.092)               | 0.656              | 0.364        | 1.135                 | 1.424           | 191.7           |
| `ls2`  | 0.307          | 7 / 4 (p 0.549)                | 0.686              | 0.456        | 0.994                 | 1.282           | 194.5           |
| `both` | 0.351          | 7 / 7 (p 1)                    | 0.635              | 0.298        | 0.984                 | 1.183           | 168.7           |

The prediction held for `lt05` and `ls2` and failed for `both`, which raised presence less than `lt05` alone and cut the
shaken share to 0.635. No arm reached 0.40, so no finalist goes to the keep rule. For scale, E299 read 0.483 with R7
off. `lt05` wins back about half of R7's presence loss and keeps the shaken share above 0.65.

`compare-lt05.txt`, `compare-ls2.txt` and `compare-both.txt` hold the full `eval:compare --keep-rule` output.
