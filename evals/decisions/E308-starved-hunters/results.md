# E308 - the last 500 ticks of starved hunters (fair-chase.md T7f)

`npm run diag:starved-hunters -- --seeds <s> --ticks 200000 --config evals/screens/results/gorge-share/control.report.json --policy live`
on the first four seeds of E307's control (`89104377` rules), hunters starved from tick 10000. Per-hunter output in
`seed-<s>.txt`. Thresholds are the ones written in fair-chase.md "Juvenile hunters (T7e)" before the run.

| Seed   | Starved hunters | Prey in view | Chases a hunter | Lost | Carcass within 600 px, never seen | A       | B       |
| ------ | --------------- | ------------ | --------------- | ---- | --------------------------------- | ------- | ------- |
| 313056 | 175             | 0.31         | 1.01            | 0.87 | 67 (0.38)                         | neither | refused |
| 337535 | 13              | 0.66         | 1.46            | 0.95 | 0 (0.00)                          | neither | refused |
| 612370 | 108             | 0.68         | 1.64            | 0.83 | 58 (0.54)                         | neither | holds   |
| 446985 | 331             | 0.25         | 1.06            | 0.87 | 110 (0.33)                        | holds   | refused |
| pooled | 627             | 0.35         | 1.15            | 0.87 | 235 (0.37)                        | half    | refused |

- **A (starve between encounters):** half holds. Starved hunters open 1.15 chases in their last 500 ticks against the
  world's 2.73, so they are chase-poor. But prey is on their rays 0.35 of ticks (over the 0.3 bar), and on two seeds two
  thirds of ticks. Seeing prey is not the whole failure: a starving hunter often sees prey and does not chase it.
- **B (no scavenging bridge):** refused at the bar (0.37 against 0.5), holds on one seed. Every hunter with a carcass
  within 600 px never came within `visionRange` of it, so a carcass the hunter does not see is common enough for a
  third of starved hunters.

New theory (A2): a starving hunter stops opening chases on prey it sees (its sprint store or energy is too low to make
a chase worth starting, or its brain does not pursue). Diagnostic T7h reads chase opening per sighting against the
hunter's energy and store, before any screen.
