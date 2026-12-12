# Handoff 2026-12-12 - scene-evidence

Read `AGENTS.md`, `docs/principles.md`, then the whole of `docs/designs/scene-evidence.md` (it is short).

## Goal and done

Build T1 to T5 of scene-evidence.md in order, one commit per task. Done is five green commits, every headline estimate on
E305 unchanged at full precision, every keep-rule verdict unchanged, and the regenerated scorecard. T6 (the review) is the
coordinator's.

## Owns

`js/evo/metric-registry/`, `scripts/scene-scorecard.mjs`, `scripts/eval-compare.mjs`, `scripts/lib/compare-*`,
`docs/scene-scorecard.md`, the measurement note of `docs/principles.md`, their tests, and the matching entries of
`docs/commands.md`. Nothing in `js/sim`, no observer and no raw metric.

## Worker budget

2 workers.

## Experiment ids

None.

## Before it stops

Commit on the chunk branch; do not push or open a PR, and leave every `**Status:**` line and the plan table to the
coordinator. Never end a turn with a background job running. Run `scripts/check.sh --fix --quick` after each task, not only at the
end. Report in under 25 lines: commits, deviations, open questions, friction with its cost.

## Ruled out

Tightening a bar or changing a verdict: this phase changes what is shown, not what is decided.
