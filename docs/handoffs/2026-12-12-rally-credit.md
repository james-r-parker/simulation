# Handoff 2026-12-12 - rally-credit

Read `AGENTS.md`, `docs/principles.md`, then `docs/designs/status-effects.md`: "Phase 6 - Applied stacks, hearing and credit"
and rows T19a to T19e. Do not read the whole plan.

## Goal and done

Build T19a to T19d of status-effects.md in order, one commit per task. T19a starts with the failing two-parent case, changes
`rulesHash`, and is a breaking commit (`!`) with the next `library/seasons.json` entry. Done is four green commits, the
re-pinned goldens explained one by one, and the exposure command for the coordinator's run. T19e (the review), the timing read
and the multi-seed exposure read are the coordinator's.

## Owns

`js/sim` (first in the merge order), `js/evo/effect-exposure.js`, `scripts/effect-exposure.mjs`, `library/seasons.json`, the tests
for them and for `test/sim/effect-*`, and the `effect-exposure` entry of `docs/commands.md`. Not `js/evo/metric-registry`,
`scripts/scene-scorecard.mjs` or `scripts/eval-compare.mjs`: the scene-evidence lane owns those.

## Worker budget

4 workers.

## Experiment ids

None.

## Before it stops

Commit on the chunk branch; do not push or open a PR, and leave every `**Status:**` line and the plan table to the
coordinator. Never end a turn with a background job running. Run `scripts/check.sh --fix --quick` after each task, not only at the
end. Report in under 25 lines: commits, deviations, open questions, friction with its cost.

## Ruled out

Raising rally strength or call frequency to make a reading appear. `answeredBite` stays 0 by default.
