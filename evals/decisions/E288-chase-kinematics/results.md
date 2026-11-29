# E288 - chase kinematics screen (chase-physics T5; ledger E288)

16 seeds x 200000 ticks, floor on, `map-elites-v6`, season 13 keys, six arms of `evals/screens/chase-kinematics.grid.json`
(run `cp2-screen`; the screen's table and verdicts are copied to `evals/screens/results/chase-kinematics/`). The
control arm has the three keys at their neutral defaults, so it is the snap-heading world.

## The prediction

Written before the run, in ledger E288: `bank` widens the fair band most, `inertia` lowers jitter and leaves the band,
`reverse` moves nothing, `all` reads hunters alive on fewer seeds than `bank`, and no arm moves a scene metric beyond
the screen's margin.

Held on `inertia` (jitter falls, the forager band stays), `reverse` (nothing moves) and the last clause (no scene
metric moves). Held on `all` versus `bank` (8 against 14 of 16 hunter seeds alive). Falsified on `bank`: in the
`audit:chase` oracle grid it does not widen the band, it narrows it (below).

## Screen verdicts

Every arm PASSES the screen's criteria and the keep rule reads no harm on every arm.

| Arm       | Jitter | Overshoot | Catch share | Escape share | Abort rate | Hunters p50 | Hunters alive | Keep rule vs control |
| --------- | ------ | --------- | ----------- | ------------ | ---------- | ----------- | ------------- | -------------------- |
| `control` | 0.215  | 0.324     | 0.231       | 0.366        | 0.398      | 7.5         | 11/16         | -                    |
| `inertia` | 0.119  | 0.333     | 0.235       | 0.355        | 0.405      | 4.5         | 11/16         | no harm              |
| `bank`    | 0.164  | 0.318     | 0.233       | 0.343        | 0.420      | 3           | 14/16         | no harm              |
| `reverse` | 0.214  | 0.304     | 0.257       | 0.339        | 0.399      | 2           | 9/16          | no harm              |
| `all`     | 0.093  | 0.329     | 0.233       | 0.348        | 0.419      | 0.5         | 8/16          | no harm              |
| `all-lo`  | 0.150  | 0.332     | 0.226       | 0.349        | 0.425      | 2           | 12/16         | no harm              |

Jitter is the hunter's turn sign flips per tick; every kinematics detector is a mean over the 16 seeds. Overshoot,
catch, escape and abort do not move beyond the 16-seed margin on any arm (differences of 0.03 or less). Jitter falls on
every arm that has inertia or a speed-coupled turn, by construction.

## Oracle grid per arm (`npm run audit:chase --config`, the arm's keys)

Catch share by start distance, predator against forager (escape is 1 minus it) and against defender; the predator's
sprint turning circle in px (control 75). Files `audit-<arm>.txt` beside this one.

| Arm       | Sprint circle | Forager 0.2 | 0.4  | 0.6  | 0.8  | Forager fair band (view shares) | Defender fair band |
| --------- | ------------- | ----------- | ---- | ---- | ---- | ------------------------------- | ------------------ |
| `control` | 75            | 0.56        | 0.47 | 0.66 | 0.63 | 0.2 to 1.0                      | 0.2, 0.6, 0.8      |
| `inertia` | 75            | 0.50        | 0.50 | 0.63 | 0.63 | 0.2 to 1.0                      | 0.6, 0.8           |
| `bank`    | 384           | 0.09        | 0.00 | 0.38 | 0.59 | 0.6, 0.8                        | 0.6, 0.8           |
| `reverse` | 75            | 0.56        | 0.47 | 0.66 | 0.63 | 0.2 to 1.0                      | 0.2, 0.6, 0.8      |
| `all`     | 384           | 0.09        | 0.00 | 0.41 | 0.53 | 0.6, 0.8                        | 0.8                |
| `all-lo`  | 190           | 0.19        | 0.06 | 0.63 | 0.59 | 0.6, 0.8, 1.0                   | 0.6, 0.8           |

The oracle evader's escape reads 0.44 to 0.53 on `control`, `inertia` and `reverse`, and 0.91 to 1.00 inside 0.4 of view
on `bank` and `all` (0.81 and 0.94 on `all-lo`): the speed-coupled turn gives a close prey a turn the oracle pursuer
cannot match, which closes the close-range band and leaves hunters catching from range. The reverse share per arm was
not re-measured: the `reverse` arm's catch and abort rates are unchanged, and the E287 reading (1.1 percent of chases)
leaves nothing for a weaker reverse to change.

## Reading

The doc's scene verdict asks that the fair band is not narrower than control's. `inertia` and `reverse` keep it;
`bank`, `all` and `all-lo` narrow it at close range in the oracle grid (their live hunters are not worse, with `bank`
14/16 alive). `inertia` is the one arm that moves jitter by a third or more (0.215 to 0.119) with hunters alive on as
many seeds as control (11/16) and the band kept for the forager.

T6 arm: `inertia` (0.5, 0, 1), chosen because it moves jitter toward realism without the hunter fall of `all` (8/16) and
without the oracle band narrowing of the speed-coupled arms; the 16-seed hunter counts are a lead, not a verdict
(control reads 7.5 and the `bank` arm 3 on the same worlds). `all-lo` was started first and stopped before it ran on, since it
narrows the oracle band; the keep rule of the speed-coupled turn waits for a later round.
