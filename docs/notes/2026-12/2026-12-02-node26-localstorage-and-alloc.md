### 2026-12-02 - Node 26 defines an empty localStorage global and makes the effect-raise allocation test flaky

Two surprises when the tests run on Node 26 (26.13.1) and not on the pinned Node 24 (`.node-version`, 24.21.0):

- Node 25 and later define a global `localStorage` getter that returns `undefined` (with an `ExperimentalWarning`)
  when `--localstorage-file` is not given. On Node 24 the global is missing, so reading it throws. `safeStorage` in
  `js/app/support.js` therefore coalesces the read to `null` (a `try`/`catch` alone does not cover it), since
  `savePrefs` in `js/app/prefs.js` checks `storage !== null`.
- The allocation test in `test/sim/effect-raise.test.js` ("allocate nothing") failed 4 of 10 runs alone on Node 26
  (best window 2112 to 4056 bytes against a bar of 1200), and passed 10 of 10 alone and 8 of 8 under 2x CPU load on
  Node 24. It depends on the Node version, not on load. A failure means every one of the 10 windows allocated, which
  points at code left unoptimised (about 14 bytes a pass) and not at background noise. Not yet looked into; it needs
  fixing before the move to Node 26.
