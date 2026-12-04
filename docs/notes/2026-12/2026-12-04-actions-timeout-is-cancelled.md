### 2026-12-04 - A GitHub Actions job that times out ends `cancelled`, not `failure`

A job that hits its `timeout-minutes` reports the conclusion `cancelled`. A dependent job with `if: ${{ failure() }}` does not run for it, so the `nightly-failure` job in `.github/workflows/nightly.yml` stayed `skipped` while the `nightly` job timed out on 6 of 10 nights from 2026-11-24, and no issue was opened. The run itself shows `cancelled` in `gh run list`, which reads like a manual cancel.

To catch both, test the result of the job you need, under `always()`: `if: ${{ always() && (needs.<job>.result == 'failure' || needs.<job>.result == 'cancelled') }}`. Without `always()` the condition is ANDed with `success()` and never runs. The `nightly` job's Tier 3 gate takes 46 to 50 minutes and `npx playwright install --with-deps chromium` took 21 minutes on 2026-12-04, so its limit went from 60 to 90.
