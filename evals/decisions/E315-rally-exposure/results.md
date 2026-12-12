# E315 - nobody calls: the rally has no exposure in the live world (status-effects.md T19e)

`node scripts/effect-exposure.mjs --seeds 1,...,16 --ticks 200000 --workers 16 --json exposure.json` on the live policy and
defaults (rulesHash `90aa8cf4b7ada126`), read from tick 10000. Output in `exposure.txt` and `exposure.json`.

| Reading                        | Value                               |
| ------------------------------ | ----------------------------------- |
| Body-ticks                     | 462024625                           |
| Hunt calls, alarm calls        | 0, 0                                |
| Rally episodes, answered kills | 0, 0                                |
| Chilled body-ticks             | 42849170 (9.3%)                     |
| Staggered body-ticks           | 73001 (0.02%)                       |
| Pack budget, rallied less lone | +120.4 px margin, -0.6 chase energy |
| Weak link                      | call availability                   |

**Detector check.** The zero is the world's, not the reader's. `test/effect-exposure.slow.test.js` and `test/evo/effect-exposure.test.js`
count planted calls, and E305 agrees: `eval.alarm_rate` is above 0 on 3 of its 128 seeds and on none of seeds 1 to 16, and
`eval.effect_share.rallied` is 0 on all of them.

- The calculator says a rally helps a hunter that hears one. No hunter has ever given a call to hear, so a change to rally
  strength cannot be read here. Whether bodies call at all is the question for `alarm-calls.md`.
- The T19a credit fix changes no default run: its goldens moved only because the hash covers the new row.
