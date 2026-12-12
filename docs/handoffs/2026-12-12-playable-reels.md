# Handoff 2026-12-12 - playable-reels

Read `AGENTS.md`, then `docs/designs/ambient-display.md`: the scene reel section and rows T29 to T31 and T41 to T44. Do not
read the whole plan.

## Goal and done

Build T41, T42 and T43 of ambient-display.md in order, one commit per task, each starting with its failing test. Done is three
green commits and `test/browser/reel.spec.js` failing on the old cut path and passing on the new one. T44 (the review and
the 4K reading on the real GPU) is the coordinator's.

## Owns

`js/app/interface-reel.js`, the recorder and manifest modules it uses, `test/app/` tests for them and
`test/browser/reel.spec.js`. For T43, the smallest change to the worker-ready path that carries `rulesHash`. Nothing in
`js/sim` or `js/evo`.

## Worker budget

2 workers.

## Experiment ids

None.

## Before it stops

Commit on the chunk branch; do not push or open a PR, and leave every `**Status:**` line and the plan table to the
coordinator. Never end a turn with a background job running. Say which browser paths ran for real and which did not. Report
workflow friction with its cost in minutes or tokens (for `docs/designs/dev-cycle.md`).

## Ruled out

Adding a muxing dependency: `AGENTS.md` allows one only when the user asks or a plan names it.
