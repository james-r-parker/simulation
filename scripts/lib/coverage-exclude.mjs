// The files coverage leaves out: shells measured end to end rather than by unit tests. vitest.config.js passes the list
// to `coverage.exclude`, and the related ratchet (`ratchet-files.mjs`) skips the same files, since no unit test loads
// them. A pattern ending `/**` covers everything under that directory; any other pattern is an exact path.

export const COVERAGE_EXCLUDE = Object.freeze([
    // Browser shells: they need a real worker or window and are covered by test/browser/app.spec.js.
    'js/worker/sim-worker.js',
    'js/app/pack/pack-worker.js',
    'js/app/pack/pack-boot.js',
    'js/app/main.js',
    'js/app/renderer/scene.js',
    'js/app/renderer/bloom.js',
    // alloc-check runs in a child process under --expose-gc.
    'scripts/alloc-check.mjs',
    // gh and vitest shells; their parsing is in scripts/lib/ci-log.mjs, ci-checks.mjs and test-report.mjs.
    'scripts/ci-failures.mjs',
    'scripts/ci-wait.mjs',
    'scripts/test-report.mjs',
    // The browser helpers only run inside Vite and Chromium (browser-perf, browser-hash).
    'scripts/browser/**',
    'scripts/lib/browser-session.mjs',
    'scripts/lib/perf-run.mjs',
    'scripts/lib/perf-v6-run.mjs',
    'scripts/lib/vite-server.mjs',
]);

/**
 * @param {string} rel repo-relative path
 * @returns {boolean} whether coverage leaves the file out
 */
export function isCoverageExcluded(rel) {
    return COVERAGE_EXCLUDE.some((pattern) =>
        pattern.endsWith('/**') ? rel.startsWith(pattern.slice(0, -2)) : rel === pattern,
    );
}
