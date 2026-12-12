# Handoff 2026-12-12 - hunter-budget

Read `AGENTS.md`, `docs/principles.md`, then `docs/designs/fair-chase.md`: "Hunter survival before tuning" and rows T7l to
T7q. Do not read the whole plan.

## Goal and done

Build T7m, T7n, T7o and T7p of fair-chase.md in order, one commit per task. Done is four green commits, the predictions for
T7m and the matched contrast written before any run, and the exact commands the coordinator runs. T7q (the review) and every
multi-seed run are the coordinator's. A short smoke run to prove the CLI works is yours.

## Owns

`scripts/chase-losers.mjs`, `scripts/lib/chase-losers*`, `js/evo/hunter-budget.js`, `js/evo/blind-bite-lineage.js`, the reflex
case files T7m names, their tests, and the `diag:chase-losers` entry of `docs/commands.md`. Nothing in `js/sim` and no default:
if the reconciliation needs a counter the sim does not expose, stop and report it.

## Worker budget

8 workers.

## Experiment ids

None. The coordinator records the replication and the confirmation.

## Before it stops

Commit on the chunk branch; do not push or open a PR, and leave every `**Status:**` line and the plan table to the
coordinator. Never end a turn with a background job running. Report what was built, anything unsure, and workflow friction
with its cost in minutes or tokens (for `docs/designs/dev-cycle.md`).

## Ruled out

Opening fewer chases (E309), losing more chases at the same age (E310), child share and landed kicks as the main cost
(E312). E313's miss contrast rests on one seed. Do not make missing cheaper: a bad behaviour that costs is selection working.
