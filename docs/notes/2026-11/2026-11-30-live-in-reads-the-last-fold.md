### 2026-11-30 - `liveIn` returns the last body folded, not the body asked for

`liveIn(world, slot, group, lane)` of `js/sim/effect-group.js` returns the lane "as the last `foldGroup` left it", whatever slot that was; the sim folds a body in `actAll` just before it reads the lane. A brain that reads `liveIn` for its own slot before it acts gets the last body folded the tick before. With one body that is its own value; with two it is the other body's, and in a fat-versus-lean pair the live turn read 0.1537 against the body's own 0.1059.

`carriedTurn` of `js/evo/turn-command.js` hit it (the make-a-living drill, the `long` arm of role-budget-chase) once `turnInertia` was above 0, and now calls `motionFactors(world, slot)` first. Any new reader of `liveIn` outside the sim phase that folds the slot needs the same call.
