### 2026-12-01 - A still body read fainter: ambush rises, freezing does not pay yet

`stillFaint` 0.5 with `stillNear` 0.6 (a still body reads at half proximity beyond 40% of view) is the default since
E304. The 16-seed screen (E303) and the 64-seed keep rule (E304) agree:

- `eval.ambush_kill_share` more than doubles (0.000323 to 0.000758 in E304), with the change's interval above 0. The
  share stays far under the 0.02 absolute share bar, so its verdict is `no-difference`.
- Freezing does not pay yet: `eval.freeze_under_threat` and `eval.freeze_survival_gain` do not move.
- No guard reads worse, and hunter presence is unchanged.

The factor scales only the proximity `writeRay` writes; the kernel's body lanes (`raySize`, `raySpeed`, `rayClosing`)
still report a still body's size and speed. Ray-geometry tests stage their worlds with `stillFaint` 1
(`senseWorld`), and the kernel reference cases run in `RECORDED_WORLD`, the world their fixtures were recorded in.
