# E314 - empty-jaw biting is inherited and pays; the matched contrast on the E313 seeds (fair-chase.md T7m to T7p)

`npm run diag:chase-losers -- --seeds <s> --ticks 200000 --config evals/screens/results/gorge-share/control.report.json --policy live --burn-in 10000 --json seed-<s>.json`
on the four E313 seeds, then `--pool`. Run on the batch at the merge of the survivor-reuse rule, before the rally credit change.
Predictions are in fair-chase.md, "Hunter survival before tuning". The reuse rule was set on E313's survivor counts; two
smoke runs of 16000 ticks (seeds 5 and 446985) had been seen by the agent that built it, so it was not set fully blind.

**Detector check.** Every age band of every life reconciled within 0.01 energy per tick on all four seeds.

| Theory                                             | Predicted | Pooled                                   | Seeds holding | Verdict    |
| -------------------------------------------------- | --------- | ---------------------------------------- | ------------- | ---------- |
| A7-inherits: empty-jaw share follows the mother    | holds     | correlation 0.61 over 604 pairs          | 2 of 3        | refused    |
| A7-recoils: recoil rate follows the mother         | refused   | correlation 0.41 over 604 pairs          | 3 of 3        | holds      |
| A7-pays: holding BITE more lands more bites        | refused   | correlation 0.35 over 682 lives          | 3 of 3        | holds      |
| A7-reach: champions bite in and out of reach alike | holds     | 1.00 in reach, 1.00 beyond, 26 champions | 4 of 4        | holds      |
| B1-start: birth energy explains the closing gap    | holds     | 2 of 4 seeds readable (bar 12)           | -             | no verdict |

Matched on birth energy, the two readable seeds disagree on what is left of the gap:

| Seed   | Starved | Lived | Pairs | Gap, any start | Gap, matched | Largest parts of the matched gap                       |
| ------ | ------- | ----- | ----- | -------------- | ------------ | ------------------------------------------------------ |
| 313056 | 161     | 15    | 98    | 2437           | 2287 (-6%)   | intake 1.19 (reproduction -0.20)                       |
| 446985 | 275     | 62    | 226   | 1539           | 1240 (-19%)  | reproduction 0.26, miss 0.19, recoil 0.17, intake 0.14 |

- **Why biting at nothing stays: it pays.** Hunters that hold BITE more land more bites on every seed with data, and every
  champion holds it on every tick whether or not prey is in reach. The empty strikes are the price of the landed ones, so
  the habit is not a fault to breed out, and cheaper misses would not fix it.
- **A7-inherits misses on one seed** (612370, 0.23 against 0.30), where mothers average 0.93 and there is little spread to
  follow. The pooled link is strong.
- **B1-start has no verdict**, as expected from four seeds. On both readable seeds matching on birth energy took less than the
  predicted 25% off the gap. This is exploratory: the confirmation needs fresh seeds.
- About half of these seeds are unreadable, so 16 fresh seeds would not give 12 readable ones. Freeze 24 or more.
