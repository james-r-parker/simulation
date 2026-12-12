# Dev cycle

**Status:** Reference - friction met while building the 2026-12-12 batch, with its cost and a proposed fix. The coordinator turns the accepted rows into tasks before the batch PR opens.

> Companion to [agent-workflow.md](agent-workflow.md), which owns the workflow as built. This doc holds what that workflow still costs: time, tokens and rework.

Every lane reports friction when it stops, and the coordinator adds a row here. A row needs a measured cost, or says that the cost is an estimate.

## Findings

| #   | Found                                                                                                | Cost                                                                                                    | Proposed fix                                                                                                 | Saves        |
| --- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------ |
| F1  | Prettier pads every table in `docs/designs/` to its widest cell                                      | 3.4 MB of 7.3 MB (47%) is padding, half of `world-balance.md`; every read of a plan pays it             | Stop aligning tables (a Prettier override or a compacting step in the docs gate), then rewrite the docs once | tokens       |
| F2  | Built task rows keep their full build story, up to 2000 characters each (`fair-chase.md` T7c to T7l) | A lane reads ten finished rows to find its own                                                          | Cut a built row to its result and experiment id; the story is in the PR and the ledger                       | tokens       |
| F3  | The default shell runs Node 26, the repo and CI run Node 24, and `engines` accepts `>=24`            | The allocation test in `effect-raise.test.js` fails on 26 (2112 against 1200) and reads as a regression | Add `.nvmrc`, and have `scripts/check.sh` refuse another major version                                       | time         |
| F4  | `AGENTS.md` says the Build queue holds seven leads; it holds five                                    | Small, but every session loads it                                                                       | Drop the count                                                                                               | tokens       |
| F5  | 96 worktrees are live, dirty or unmerged, some merged weeks ago                                      | `git worktree list` is 10 KB; `worktree-gc.sh` removes none of them                                     | List the old ones once for the user, with what each still holds, and remove what they approve                | tokens, disk |
