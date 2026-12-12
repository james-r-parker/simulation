# Handoff 2026-12-12 - class-audit

Read `AGENTS.md`, `docs/principles.md`, then `docs/designs/body-genes.md`: the "Phase 8 - Active menu audit" section and its
task rows. Do not read the whole plan.

## Goal and done

Build T22a, T22b and T22c of body-genes.md in order, one commit per task. Done is three green commits, `npm run traits` output
and `rulesHash` unchanged, and the audit JSON produced for all five menus. T22d (the review) is the coordinator's.

## Owns

`scripts/traits.mjs` and its helpers, `js/evo/trait-cohorts.js`, `test/traits-audit.test.js`,
`test/evo/role-tradeoffs.slow.test.js`, `test/evo/trait-cohorts.test.js`, and the `traits` entry of `docs/commands.md`.
Read `js/sim` and the role-budget modules; do not change them.

## Worker budget

4 workers.

## Experiment ids

None.

## Before it stops

Commit on the chunk branch; do not push or open a PR, and leave every `**Status:**` line and the plan table to the
coordinator. Never end a turn with a background job running. When a number pinned by the plan does not reproduce, report
the plan's value and the measured one; do not adjust the fixture to fit. Report workflow friction with its cost in minutes
or tokens (for `docs/designs/dev-cycle.md`).

## Ruled out

Fat-only spans (E275, `WORSE` on hunter catches). No menu is widened here.
