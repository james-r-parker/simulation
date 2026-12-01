import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    BASE_INSTALL_ARGS,
    MIN_MS_DELTA,
    PHASE_STEP_SHARE,
    SKIP_EXIT,
    compare,
    formatRows,
    main,
    parseArgs,
    relativeNoise,
    skipReason,
} from '../scripts/bench-compare.mjs';

/**
 * @param {number} step step time in ms
 * @returns {Record<string, number>} a recorded bench run
 */
function run(step) {
    return { 'bench.step_ms@500': step, 'bench.phase.sense_ms@500': step / 2, 'other.metric': 1 };
}

const BASE = [10, 10.2, 9.8, 10.1, 9.9].map(run);

describe('compare', () => {
    it('passes a head median 9% above the base median', () => {
        const rows = compare(BASE, [10.9, 10.9, 10.9, 10.9, 10.9].map(run));
        expect(rows.every((row) => row.ok)).toBe(true);
    });

    it('passes a millisecond metric whose rise is below MIN_MS_DELTA, however large the ratio', () => {
        // PR #319: the invariants phase read base 0.0001, head 0.0002 (+100%) on a phase that does nothing.
        const tiny = compare(
            [{ 'bench.phase_ms.invariants@500': 0.0001 }],
            [{ 'bench.phase_ms.invariants@500': 0.0002 }],
        );
        expect(tiny[0].ok).toBe(true);
        const real = compare(
            [{ 'bench.phase_ms.sense@500': 1 }],
            [{ 'bench.phase_ms.sense@500': 1 + MIN_MS_DELTA * 40 }],
        );
        expect(real[0].ok).toBe(false);
    });

    it("passes a phase whose rise is under PHASE_STEP_SHARE of its row's step, and fails one above it", () => {
        // PR #685: the 7680-wide world's field phase read base 0.0589, head 0.0769 (+30.6%) on a 4.96 ms step.
        const row = (/** @type {number} */ field) => ({
            'bench.step_ms@500w7680': 4.96,
            'bench.phase_ms.field@500w7680': field,
        });
        const small = compare([row(0.0589)], [row(0.0769)]);
        expect(small.find((r) => r.metric === 'bench.phase_ms.field@500w7680')?.ok).toBe(true);
        const large = compare([row(0.0589)], [row(0.0589 + PHASE_STEP_SHARE * 4.96 * 1.5)]);
        expect(large.find((r) => r.metric === 'bench.phase_ms.field@500w7680')?.ok).toBe(false);
    });

    it('reads the step floor from the same row only, and never relaxes the step metric', () => {
        const base = { 'bench.step_ms@500': 100, 'bench.step_ms@500w7680': 1, 'bench.phase_ms.field@500w7680': 0.1 };
        const head = { 'bench.step_ms@500': 120, 'bench.step_ms@500w7680': 1, 'bench.phase_ms.field@500w7680': 0.2 };
        const rows = compare([base], [head]);
        expect(rows.find((r) => r.metric === 'bench.phase_ms.field@500w7680')?.ok).toBe(false);
        expect(rows.find((r) => r.metric === 'bench.step_ms@500')?.ok).toBe(false);
    });

    it('fails a head median 11% above the base median', () => {
        const rows = compare(BASE, [11.1, 11.1, 11.1, 11.1, 11.1].map(run));
        expect(rows.filter((row) => !row.ok).map((row) => row.metric)).toContain('bench.step_ms@500');
    });

    it('uses the median, so one slow outlier run does not fail', () => {
        const rows = compare(BASE, [10, 10, 10, 10, 90].map(run));
        expect(rows.every((row) => row.ok)).toBe(true);
    });

    it('compares only bench metrics present in both trees', () => {
        const head = [{ 'bench.step_ms@500': 10, 'bench.new_ms': 1 }];
        const rows = compare([run(10)], head);
        expect(rows.map((row) => row.metric)).toEqual(['bench.step_ms@500']);
    });
});

describe('formatRows', () => {
    it('prints base median, head median and change, marking failures', () => {
        const lines = formatRows(compare([run(10)], [run(11.1)]));
        expect(lines[0]).toBe('FAIL bench.phase.sense_ms@500: base 5, head 5.55, change +11.0% (limit +10.0%)');
    });
});

describe('skipReason', () => {
    const withBench = JSON.stringify({ scripts: { bench: 'node scripts/bench.mjs' } });

    it('skips a base equal to HEAD', () => {
        expect(skipReason({ baseSha: 'a', headSha: 'a', basePackageJson: withBench })).toMatch(/HEAD/);
    });

    it('skips a base without a bench script', () => {
        const basePackageJson = JSON.stringify({ scripts: { test: 'vitest' } });
        expect(skipReason({ baseSha: 'a', headSha: 'b', basePackageJson })).toMatch(/no bench script/);
    });

    it('skips a base without a package.json', () => {
        expect(skipReason({ baseSha: 'a', headSha: 'b', basePackageJson: null })).toMatch(/no bench script/);
    });

    it('runs when the base differs and has a bench script', () => {
        expect(skipReason({ baseSha: 'a', headSha: 'b', basePackageJson: withBench })).toBeNull();
    });
});

describe('parseArgs', () => {
    it('parses --base, --sizes and --skip-check', () => {
        expect(parseArgs(['--base', 'HEAD~1', '--sizes=100,250', '--skip-check'])).toEqual({
            base: 'HEAD~1',
            sizes: '100,250',
            skipCheck: true,
            runs: 5,
            threshold: 0.1,
            noise: 0,
            self: false,
            headConfig: null,
        });
    });

    it('defaults to no base and 500 agents', () => {
        expect(parseArgs([])).toEqual({
            base: null,
            sizes: '500',
            skipCheck: false,
            runs: 5,
            threshold: 0.1,
            noise: 0,
            self: false,
            headConfig: null,
        });
    });

    it('rejects bad sizes and unknown arguments', () => {
        expect(() => parseArgs(['--sizes=a'])).toThrow(/--sizes/);
        expect(() => parseArgs(['--nope'])).toThrow(/unknown argument/);
        expect(() => parseArgs(['--runs=0'])).toThrow(/--runs/);
        expect(parseArgs(['--runs=2']).runs).toBe(2);
    });

    it('takes --head-config for the head run only', () => {
        expect(parseArgs(['--head-config=bench/configs/neutral-effects.json']).headConfig).toBe(
            'bench/configs/neutral-effects.json',
        );
    });
});

// Git exports GIT_DIR and friends to hooks; a child process that inherits them acts on the wrong repository.
const ENV = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
const BENCH_JS = `const fs = require('node:fs');
const ms = Number(fs.readFileSync('ms.txt', 'utf8'));
console.log(JSON.stringify({ 'bench.step_ms@500': ms }));
`;
const LOCK = {
    name: 'fake',
    version: '1.0.0',
    lockfileVersion: 3,
    requires: true,
    packages: { '': { name: 'fake', version: '1.0.0' } },
};

/** @type {string[]} */
const dirs = [];

/**
 * @param {string} cwd repository directory
 * @param {string[]} args git arguments
 * @returns {string} trimmed stdout
 */
function git(cwd, args) {
    return execFileSync('git', args, { cwd, env: ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/**
 * @param {string} dir repository directory
 * @param {{ms: number, bench: boolean}} state the tree to commit
 */
function commitTree(dir, { ms, bench }) {
    const scripts = bench ? { bench: 'node bench.js' } : {};
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'fake', version: '1.0.0', scripts }));
    writeFileSync(join(dir, 'package-lock.json'), JSON.stringify(LOCK));
    writeFileSync(join(dir, 'bench.js'), BENCH_JS);
    writeFileSync(join(dir, 'ms.txt'), String(ms));
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-q', '--allow-empty', '-m', `ms ${ms}`]);
}

/**
 * @param {{base: {ms: number, bench: boolean}, head: {ms: number, bench: boolean} | null}} trees the two commits
 * @returns {string} the throwaway repository
 */
function makeRepo({ base, head }) {
    const dir = mkdtempSync(join(tmpdir(), 'bench-compare-test-'));
    dirs.push(dir);
    git(dir, ['init', '-q']);
    git(dir, ['config', 'user.email', 't@example.com']);
    git(dir, ['config', 'user.name', 't']);
    git(dir, ['config', 'commit.gpgsign', 'false']);
    commitTree(dir, base);
    if (head) {
        commitTree(dir, head);
    }
    return dir;
}

/**
 * @param {string} dir repository directory
 * @param {string[]} extra extra arguments
 * @returns {number} main's exit code, with its output silenced
 */
function runMain(dir, extra = []) {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
        return main(['--base', 'HEAD~1', '--runs=2', ...extra], dir);
    } finally {
        log.mockRestore();
    }
}

/** @param {string} dir repository directory */
function expectNoWorktreeLeft(dir) {
    const entries = git(dir, ['worktree', 'list']).split('\n');
    expect(entries).toHaveLength(1);
}

describe('main (end to end on a throwaway repository)', () => {
    afterEach(() => {
        for (const dir of dirs.splice(0)) {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('exits 0 when head is within 10% of base', () => {
        const dir = makeRepo({ base: { ms: 100, bench: true }, head: { ms: 105, bench: true } });
        expect(runMain(dir)).toBe(0);
        expectNoWorktreeLeft(dir);
    });

    it('exits 1 when head is 50% slower than base', () => {
        const dir = makeRepo({ base: { ms: 100, bench: true }, head: { ms: 150, bench: true } });
        expect(runMain(dir)).toBe(1);
        expectNoWorktreeLeft(dir);
    });

    it('skips when the base has no bench script', () => {
        const dir = makeRepo({ base: { ms: 100, bench: false }, head: { ms: 100, bench: true } });
        expect(runMain(dir)).toBe(SKIP_EXIT);
        expectNoWorktreeLeft(dir);
    });

    it('skips when the base is HEAD', () => {
        const dir = makeRepo({ base: { ms: 100, bench: true }, head: null });
        expect(main(['--base', 'HEAD', '--runs=2'], dir)).toBe(SKIP_EXIT);
        expectNoWorktreeLeft(dir);
    });

    it('--self benches HEAD against a second checkout of itself and exits 0 with no worktree left', () => {
        const dir = makeRepo({ base: { ms: 100, bench: true }, head: null });
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            expect(main(['--self', '--runs=2'], dir)).toBe(0);
            const text = log.mock.calls.map((call) => String(call[0])).join('\n');
            expect(text).toContain('noise only');
            expect(text).toContain('change +0.0%');
        } finally {
            log.mockRestore();
        }
        expectNoWorktreeLeft(dir);
    });

    it('--self still skips a HEAD with no bench script', () => {
        const dir = makeRepo({ base: { ms: 100, bench: false }, head: null });
        expect(main(['--self', '--runs=2'], dir)).toBe(SKIP_EXIT);
    });

    it('skips when origin/main is missing and no base is given', () => {
        const dir = makeRepo({ base: { ms: 100, bench: true }, head: { ms: 100, bench: true } });
        expect(main(['--runs=2'], dir)).toBe(SKIP_EXIT);
    });

    it('uses the merge base with origin/main when HEAD is ahead of it', () => {
        const dir = makeRepo({ base: { ms: 100, bench: true }, head: { ms: 100, bench: true } });
        git(dir, ['update-ref', 'refs/remotes/origin/main', 'HEAD~1']);
        expect(main(['--runs=2', '--skip-check'], dir)).toBe(0);
    });

    it('falls back to the last origin/main commit older than a day when HEAD is origin/main', () => {
        const dir = makeRepo({ base: { ms: 100, bench: true }, head: { ms: 100, bench: true } });
        git(dir, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
        expect(main(['--runs=2', '--skip-check'], dir)).toBe(SKIP_EXIT);
    });

    it('throws when the base ref does not exist', () => {
        const dir = makeRepo({ base: { ms: 100, bench: true }, head: { ms: 100, bench: true } });
        expect(() => main(['--base', 'nope'], dir)).toThrow();
    });
});

describe('parseArgs --self', () => {
    it('is off by default and on with --self', () => {
        expect(parseArgs([]).self).toBe(false);
        expect(parseArgs(['--self']).self).toBe(true);
    });

    it('refuses --base with --self', () => {
        expect(() => parseArgs(['--self', '--base', 'main'])).toThrow(/--self/);
    });
});

describe('base worktree install', () => {
    it('logs errors only, so npm warnings do not fill the digest', () => {
        expect(BASE_INSTALL_ARGS).toContain('--loglevel=error');
        expect(BASE_INSTALL_ARGS.slice(0, 2)).toEqual(['ci', '--ignore-scripts']);
    });
});

describe('compare with a noise-widened limit', () => {
    const noisyBase = [8, 12, 10, 9, 11].map(run);

    it('relativeNoise is the standard deviation over the mean, 0 for one run', () => {
        expect(relativeNoise([10, 10, 10])).toBe(0);
        expect(relativeNoise([10])).toBe(0);
        expect(relativeNoise([8, 12])).toBeCloseTo(Math.sqrt(8) / 10, 10);
    });

    it('fails a +20% head on a quiet base by default and passes it on a noisy base with --noise', () => {
        const head = [12, 12, 12, 12, 12].map(run);
        expect(compare(noisyBase, head).every((row) => row.ok)).toBe(false);
        const rows = compare(noisyBase, head, 0.1, 3);
        expect(rows.every((row) => row.ok)).toBe(true);
        expect(rows[0].limit).toBeGreaterThan(0.2);
    });

    it('still fails a head far past three times the noise', () => {
        const rows = compare(BASE, [20, 20, 20, 20, 20].map(run), 0.1, 3);
        expect(rows.some((row) => !row.ok)).toBe(true);
    });

    it('never goes below the threshold on a quiet base', () => {
        const rows = compare([10, 10, 10].map(run), [10.5, 10.5, 10.5].map(run), 0.1, 3);
        expect(rows[0].limit).toBe(0.1);
    });

    it('prints the limit used per row', () => {
        const rows = compare(noisyBase, [13, 13, 13, 13, 13].map(run), 0.1, 3);
        expect(formatRows(rows)[0]).toMatch(/\(limit \+\d+\.\d%\)$/);
    });

    it('parseArgs reads --threshold and --noise and rejects bad values', () => {
        expect(parseArgs(['--threshold=0.25', '--noise=3'])).toMatchObject({ threshold: 0.25, noise: 3 });
        expect(parseArgs([])).toMatchObject({ threshold: 0.1, noise: 0 });
        expect(() => parseArgs(['--noise=-1'])).toThrow(/--noise/);
        expect(() => parseArgs(['--threshold=abc'])).toThrow(/--threshold/);
    });
});
