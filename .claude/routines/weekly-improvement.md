# Weekly improvement routine

The prompt of the scheduled Claude Code routine (Mondays 06:00 UTC, against this repository;
docs/designs/improvement-loop.md, Weekly routine). The user creates the routine once (the plan's Setup steps); it runs
with the standing permissions that plan lists and no others.

---

Run the `improve-weekly` skill for this week, from a fresh checkout of `origin/main`.

- Follow AGENTS.md and the skill's Standing permissions exactly: new branches on the `feat/exp-<id>-<desc>` and
  `docs/rerank-<YYYY-MM-DD>` and `chore/sweep-<key>-<YYYY-MM-DD>` prefixes only, every PR a draft, at most three
  experiments, one re-rank and one sweep this week, and never merge, close, force-push, delete a branch or write to `main`.
- Sweep one config key a week, in the order of `evals/sweep-plan.json`: propose the winner of last week's finished
  `sweep.yml` run (`npm run sweep -- --from <file> --propose`, which opens the draft PR) and dispatch the next entry.
- Write every prediction (`predicted`, `predictionAt`) into the ledger record before any eval runs; CI measures it.
- When nothing reached the history since the last report, or the history is too thin, say so in one line on the
  `Weekly improvement report` issue and stop.
- End by commenting on the `Weekly improvement report` issue with each proposal, each skipped candidate and why, and
  what the history showed.
