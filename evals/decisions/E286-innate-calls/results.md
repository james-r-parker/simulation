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

### Screen (16 seeds, `evals/screens/results/innate-calls/`)

Per-arm readings summarised by script from the four reports (`non-null` is seeds out of 16):

| Metric                                     | control | r1-alarm        | r2-huntcall    | r1-r2          |
| ------------------------------------------ | ------- | --------------- | -------------- | -------------- |
| `eval.alarm_rate` mean (nonzero seeds)     | 0 (0)   | 0.223 (16)      | 0.000008 (2)   | 0.190 (16)     |
| `eval.alarm_lift` non-null seeds           | 0       | 16 (mean 0.64)  | 2              | 16 (mean 0.67) |
| `eval.alarm_response` non-null seeds       | 0       | 16 (0.0026)     | 1              | 16 (0.0027)    |
| `eval.hunt_call_answer` non-null (nonzero) | 0       | 0               | 16 (11)        | 16 (9)         |
| `eval.hunt_call_lift` non-null             | 0       | 0               | 16 (mean 0.50) | 16 (mean 0.49) |
| `eval.pack_kills_per_eaten_death` mean     | 0.108   | 0.108           | 0.096          | 0.109          |
| `eval.hoarse_call_share`                   | null    | 0 (16 non-null) | 0 (4)          | 0 (16)         |

Fire share, `npm run audit:signals` on `r1-r2` (16 seeds, `census-r1-r2.txt`): ALARM 0.003 (control 0.000), chatter 0.00 per 100
agent-ticks, alarm inputs nonzero on 0.017 of samples (control dead); HUNT reads 0.000 at three decimals in the pooled census
(hunters are a minority of the 32 sampled agents) yet `hunt_call_lift` is non-null on 16 of 16 seeds, so hunters do call.

Compare against control (`npm run eval:compare -- --keep-rule`, 16 seeds): `eval.fed_median_lifespan` +4.1 to +6.7 percent
and `eval.food_energy_per_1k` -5.7 to -8.7 percent, every interval spanning 0 (`no-difference`) in all three arms;
`eval.pack_kills_per_eaten_death` `no-difference`; the guards `alive`, `under80` and `held` read no harm in every arm (the
smallest loss each detects at 16 seeds is 6 to 12 seeds, so this is a screen, not the keep rule); `eval.alarm_rate` is
`unverified`, so it has no verdict. The `r1-r2` arm meets the adoption bar (hunters alive 13/16, seeds under 80 2/16 as control).

### Keep rule (64 matched floor-on seeds, `evals/screens/innate-calls-keep-rule.grid.json`)

(pending: run `e286kr`)
