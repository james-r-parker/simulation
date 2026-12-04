---
name: improve-weekly
description: Use when running the weekly improvement routine, or when asked to "propose this week's experiments", "read the nightly history", "what should we try next" from the eval history. Reads the nightly eval history, the eval-trend issues and the ledger, then proposes at most three experiments, one re-rank and one config sweep as draft PRs, runs the retro when it is due, refreshes the dashboard and reports on the Weekly improvement report issue.
---

# improve-weekly

## Overview

The nightly CI appends one line per `main` eval to `evals/history.jsonl` on the orphan `eval-history` branch, and its
trend check opens `eval-trend` issues (docs/designs/improvement-loop.md, Nightly history). This skill turns that record
into proposals. It proposes; it never decides. Every proposal is a draft PR that waits for the user.

**Core principle:** a proposal states its prediction before any run, and CI, not this skill, measures it.

## Standing permissions

These are the only outward actions this skill takes (improvement-loop.md, Standing permissions). Anything else needs
the user's ask in the session.

- Push **new** branches only, named `feat/exp-<id>-<desc>` (an experiment), `docs/rerank-<YYYY-MM-DD>` (a re-rank) or
  `chore/sweep-<key>-<YYYY-MM-DD>` (a sweep, made by `npm run sweep -- --propose`) or `docs/retro-r<n>` (a retro), and open
  each as a **draft** PR to `main`.
- At most **3 experiments, 1 re-rank, 1 sweep and 1 retro** a week. Count this week's open and closed PRs on those prefixes first.
- Dispatch `.github/workflows/sweep.yml` (it only reads and uploads artifacts) for the next sweep-plan entry.
- Add the `run-experiment` label to its own experiment PRs.
- Comment on the pinned `Weekly improvement report` issue.
- Never: push to a branch it did not create, merge, close, force-push, delete a branch, or write to `main`.

## Steps

1. **Read the history.**

    ```bash
    git fetch origin eval-history
    git show origin/eval-history:evals/history.jsonl > /tmp/history.jsonl
    node scripts/trend.mjs --history /tmp/history.jsonl --dry-run
    ```

    The dry run prints each lane's newest segment (policy and seed count), its distinct shas, its decision metrics and
    any flag. Also read the open issues (`gh issue list --label eval-trend --state open`), the newest ledger records
    (`node scripts/experiment.mjs list --since <four weeks ago>`) and the Build queue in `docs/designs/README.md`.

2. **Stop when nothing changed or the history is thin.** When the history holds no line dated after the weekly
   issue's last report comment, comment "no change since <date>" and stop: the nightly evals ran on no new `main`
   commit. When the 16-seed lane's newest segment has fewer than three distinct shas, comment
   "insufficient history: <n> shas in segment <key>" on the weekly issue and stop.

3. **Pick at most three experiments.** Candidates, in order:
    - an open `eval-trend` issue: find the commit in its sha range that moved the metric (`git log <first>..<newest>`),
      and propose the revert or the fix, following `debug-sim` when the cause is unclear;
    - a ledger record whose outcome names a follow-up still untried ("Outcome to task" in `run-evolution-loop`);
    - a queued phase whose Targets the history says are already met or already out of reach.

    Skip a candidate that changes files outside `js/evo/`, `js/sim/config-defaults.js` with
    `test/sim/golden.slow.test.js`, and `evals/`, or that the ledger already tried with the same change.

4. **Open each experiment PR.** For each, on a new `feat/exp-<id>-<desc>` branch cut from `origin/main`:
    - `node scripts/experiment.mjs new --plan <doc.md> [--task <id>]` writes the record; fill in `hypothesis`,
      `prediction`, `targets` (registered, directional metrics only), `predicted` (each target to `better`, `worse` or
      `no-difference`) and `predictionAt` (now, UTC, `YYYY-MM-DDTHH:MMZ`) **before** any run, and `kind: "compare"`;
    - make the change, with its test, in the same branch (`run-evolution-loop`, prediction first);
    - a change to `rulesHash` takes a breaking title and its `library/seasons.json` entry (AGENTS.md Hard rules);
    - `scripts/check.sh --fix --quick`, push, `gh pr create --draft`, then `gh pr edit <n> --add-label run-experiment`.
      CI (`.github/workflows/experiment.yml`) runs both arms and comments the table.

5. **Propose a re-rank** only when ledger verdicts say a queued lead would help more or less than its rank. On
   `docs/rerank-<YYYY-MM-DD>`, edit the `**Priority:**` lines (ranks stay unique; never move a doc whose reason starts
   with `pinned`), run `node scripts/designs-index.mjs --write`, and open a draft PR whose body cites the ledger ids.

6. **Sweep one config key** (at most one sweep a week; `npm run sweep` in docs/commands.md). Sweeps take hours, so a
   sweep is dispatched one week and proposed the next:
    - propose: when the newest `sweep.yml` run (`gh run list --workflow sweep.yml`) finished green and no
      `chore/sweep-<key>-*` PR exists for its key, `gh run download <id> --name sweep`, then on a fresh `origin/main`
      checkout `npm run sweep -- --from <the file> --propose`. It opens one draft PR on `chore/sweep-<key>-<date>`, or
      prints "no winner" and opens nothing; either way report it;
    - dispatch: take the next entry of `evals/sweep-plan.json` (in order) whose key has no `evals/sweeps/<key>-*.json`
      on `main`, no open `chore/sweep-<key>-*` PR and no sweep run in flight, and run
      `gh workflow run sweep.yml --ref main -f key=<key> -f values=<a,b> -f primary=<metric>`. The plan is exhausted
      when every key has a sweep file: say so and dispatch nothing.

7. **Retro** (`npm run retro`, docs/commands.md) when `node scripts/retro.mjs --due` exits 0: the ledger holds five
   entries newer than the newest retro. Otherwise say "retro not due" and go on.
    - `npm run retro` writes `evals/retros/R<n>.json` (it needs `gh`): the prediction hit rate, each gate's failure rate
      over the last 50 `check` runs (runs with no `gates` artifact are counted as missing) and skill adherence. Read it
      with a script, not whole.
    - Open a draft PR on `docs/retro-r<n>` that commits the retro file (the next due check counts from it) and, when a
      number shows a rule or skill being skipped or a gate flaking, one change to a skill, `AGENTS.md` or
      `docs/designs/STYLE.md` that answers it, citing the retro and its number in the PR body. `AGENTS.md` is at its byte
      cap, so a change to it swaps a line.
8. **Dashboard.** `npm run dashboard` builds `evals/dashboard/data.json` from the history, ledger and retros; the page is
   `evals/dashboard/index.html`.
    - With the Artifact tool, publish the page as a private claude.ai Artifact (`file_path` `evals/dashboard/index.html`,
      `files` `{"data.json": "evals/dashboard/data.json"}`), passing the `url` in the `Dashboard artifact:` line of
      `.claude/routines/weekly-improvement.md` so each week republishes the same link. The first publish has no URL: put
      the new one in the retro PR's change to that line when one is open, and in the report otherwise, for the user to add.
    - Without it, attach `data.json` to the weekly issue comment. A comment holds 65536 characters and `data.json` is
      larger, so where the routine can only post text, post the headline metrics' series in a `<details>` block and
      say the file was not attached.
9. **Report.** Comment on the `Weekly improvement report` issue: one line per proposal (PR link, the metric or issue it
   answers, the prediction), one line for the sweep (proposed, no winner, dispatched or exhausted), one line for the retro
   (R<n> PR, or not due) and the dashboard (link), one line per candidate skipped and why, and the history read (lanes, shas, flags).

## Red flags

- A prediction written after a run, or a `predictionAt` later than the run's start.
- A target that is not `verified` or whose `minSeedsFor` exceeds 16 (the experiment cannot give it a verdict).
- More than three experiment PRs, one re-rank, one sweep or one retro in a week, or a PR that is not a draft.
- Sweeping `brainHidden`, `rayCount` or any key that changes the brain layout (the command refuses it).
- Rescuing a failing behaviour by lowering its cost; dying of a bad behaviour is selection working.
- Reading a whole report instead of summarising it with a script.
