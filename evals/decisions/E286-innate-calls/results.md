# E286 - innate calls: ALARM and HUNT born within reach

16 seeds x 200000 ticks, `map-elites-v6`, floor on, screen `evals/screens/innate-calls.grid.json`. Rows R1 to R3 of
`docs/designs/senses-and-motor.md` Phase 4 (the `E-SM-4b` record).

## The change

`applyInstinct` (`js/evo/instinct.js`) gains two terms, each behind a numeric switch whose default 0 leaves the genome
bit-identical (a test pins it), and both read only when a newborn genome is drawn (children inherit and mutate the prior):

- `instinctAlarm` (R1): a non-hunter's `threat` strength into `ALARM` skip weight, `instinctAlarm` x `instinctWeight`, clamped
  at `WEIGHT_CLAMP` (4).
- `instinctHuntCall` (R2): a hunter's `prey` strength into `HUNT`, the same shape.

The silent bias stays (-2 x `instinctWeight`), so a newborn is silent with nothing in view.

Arithmetic. The call fires when tanh of the pre-activation exceeds 0.65, that is, pre above atanh(0.65) = 0.775. Ray strength
is proximity, `1 - distance / range` (`js/sim/ray-march.js`), so the skip term adds `w x s`. From bias -2 the pre-activation
reaches 0.775 when `w x s` is 2.775. At the clamp (w = 4) that is strength 0.69, a threat or prey in the nearest 31 percent
of the ray range, with the random fill and the hidden units moving it either way. The brief's "strength about 0.5" is not
reachable with the bias kept: at s = 0.5 even w = 4 gives pre 0.0 (tanh 0). So 4 is the value, the most the prior can carry,
and the call stays a close-range act; a bias nearer threshold is R3.

## The prediction

Written before the run (the same text is in `evals/ledger/E286.json`):

- Scenes: "Call, or don't" (alarm) and "Pack, or loner" (hunt call) of `docs/principles.md`; selection rule 9 (no call reward).
- ALARM fire share (`npm run audit:signals`) goes from 0.000 to between 0.001 and 0.05 on `r1-alarm`; HUNT likewise on
  `r2-huntcall`. Above 0.2 is a chatterer and falsifies.
- `eval.alarm_rate` nonzero on at least 12 of 16 seeds in R1; `eval.alarm_response` and `eval.alarm_lift` non-null on more seeds
  than control.
- `eval.hunt_call_answer` and `eval.hunt_call_lift` (null on every control seed) non-null on at least 4 of 16 seeds in R2.
- `eval.pack_kills_per_eaten_death` does not fall.
- Keep-rule guards not WORSE; a call costs energy, so a small cost is expected and a WORSE guard refuses.
- Falsified: fire share stays 0.000 (then R3 is built) or exceeds 0.2.

## Results

(pending)
