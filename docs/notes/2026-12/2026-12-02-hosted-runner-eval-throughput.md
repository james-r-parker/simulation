### 2026-12-02 - A hosted runner evaluates about 2.1 times slower than the dev machine, with 4 workers best

Measured for improvement-loop.md T1b on a one-off `ubuntu-latest` job (public repo, run 46896320796): 4 vCPUs (AMD EPYC
9V74, 2 physical cores with SMT), 16 GB, Node 24.21.0 from `.node-version`.

`npm run bench:parallel -- --counts 1,2,3,4 --ticks 2000 --agents 500`:

| Workers | Ticks/s | Per worker | Gain  |
| ------- | ------- | ---------- | ----- |
| 1       | 288     | 288        | 1.00x |
| 2       | 537     | 268        | 1.86x |
| 3       | 600     | 200        | 2.08x |
| 4       | 623     | 156        | 2.16x |

`npm run eval -- --seeds 4 --ticks 20000 --policy map-elites-v6 --workers 4` took 49.4 s on the runner and 24.7 s on the
dev machine (32 threads, no contention at 4 workers). The per-seed ratio is 1.9 to 2.4, about 2.1, and the four
worldHashes match, so a nightly report is the dev machine's report. 3 workers took 40.8 s for 3 seeds; 4 workers give the
most throughput.

The dev machine's 16-seed 200000-tick reports (12 workers, 2026-11-21) take a mean of about 600 s a seed and at most
1030 s. On the runner that is about 1260 s a seed and 2160 s for the slowest. At 4 workers, 16 seeds take about 84 minutes
plus a tail of up to 36, and 32 seeds about 168 plus the tail. `nightly-eval` gets `timeout-minutes` 180 and
`nightly-eval-wide` 300; a hosted job may run 360.
