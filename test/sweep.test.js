// reads: evals/sweep-plan.json
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { main, parseArgs } from '../scripts/sweep.mjs';
import { runSweep } from '../scripts/lib/sweep-run.mjs';
import {
    bestWinner,
    isCandidate,
    isWinner,
    parseValue,
    sweepFile,
    sweepPath,
    SWEEP_SEEDS,
    SWEEP_TICKS,
    sweepProblems,
    verdictOf,
} from '../scripts/lib/sweep.mjs';
import { report } from './fixtures/history-report.mjs';

const PRIMARY = 'eval.food_energy_per_1k';
const GUARD = 'eval.median_lifespan';
const BASE = { [PRIMARY]: 100, [GUARD]: 1000 };
const plan = {
    key: 'foodPatchRegrow',
    values: [0.0006],
    primary: PRIMARY,
    policy: 'map-elites-v6',
    ticks: 200000,
    seeds: 16,
};

/**
 * @param {Record<string, number>} levels metric levels
 * @param {number} [firstSeed] the first seed
 * @returns {Record<string, any>} a fixture report whose config carries the swept key
 */
const arm = (levels, firstSeed = 1) =>
    report(levels, { firstSeed, config: { maxAgents: 100, foodPatchRegrow: 0.0006 } });
const base = (firstSeed = 1) => report(BASE, { firstSeed });

describe('sweepProblems', () => {
    it('lets a plain numeric key on the registered primary run', () => {
        expect(sweepProblems(plan)).toEqual([]);
    });

    it('refuses brainHidden, rayCount and anything else that changes the layout', () => {
        for (const key of ['brainHidden', 'rayCount']) {
            const [problem] = sweepProblems({ ...plan, key, values: [8] });
            expect(problem).toContain('changes the brain layout');
        }
    });

    it('refuses fewer than 16 seeds, and more than 16 (no room to confirm)', () => {
        expect(sweepProblems({ ...plan, seeds: 15 }).join()).toContain('under the 16');
        expect(sweepProblems({ ...plan, seeds: 17 }).join()).toContain('no room to confirm');
    });

    it('refuses an unknown key, a nested key, a wrong type, the default and a value the config refuses', () => {
        expect(sweepProblems({ ...plan, key: 'noSuchKey' }).join()).toContain('not a config key');
        expect(sweepProblems({ ...plan, key: 'flora' }).join()).toContain('not a number or a boolean');
        expect(sweepProblems({ ...plan, values: [true] }).join()).toContain('is a number');
        expect(sweepProblems({ ...plan, values: [0.0005] }).join()).toContain('is the default');
        expect(sweepProblems({ ...plan, values: [-1] }).join()).toContain('refused by the config');
        expect(sweepProblems({ ...plan, values: [] }).join()).toContain('names no value');
    });

    it('refuses a primary that is unknown, a watch metric or not verified', () => {
        expect(sweepProblems({ ...plan, primary: 'eval.nope' }).join()).toContain('not a registered metric');
        expect(sweepProblems({ ...plan, primary: 'eval.deliberate_food_energy_per_1k' }).join()).toContain(
            'no direction',
        );
    });

    it('refuses a policy that is not a plain name', () => {
        expect(sweepProblems({ ...plan, policy: 'a b; rm' }).join()).toContain('plain name');
    });
});

describe('parseValue', () => {
    it('reads numbers and booleans and refuses the rest', () => {
        expect(parseValue('0.0006')).toBe(0.0006);
        expect(parseValue('true')).toBe(true);
        expect(() => parseValue('abc')).toThrow('not a number');
        expect(() => parseValue('')).toThrow('not a number');
    });
});

describe('candidate and winner rules', () => {
    const options = { key: 'foodPatchRegrow', primary: PRIMARY };

    it('makes a value better on the primary and worse on nothing a candidate', () => {
        const verdict = verdictOf(base(), arm({ [PRIMARY]: 130, [GUARD]: 1000 }), options);
        expect(verdict.primary?.verdict).toBe('better');
        expect(verdict.worse).toEqual([]);
        expect(isCandidate(verdict)).toBe(true);
    });

    it('rejects a value that is better on the primary but worse on another directional metric', () => {
        const verdict = verdictOf(base(), arm({ [PRIMARY]: 130, [GUARD]: 600 }), options);
        expect(verdict.primary?.verdict).toBe('better');
        expect(verdict.worse).toEqual([GUARD]);
        expect(isCandidate(verdict)).toBe(false);
    });

    it('rejects a value that does not move the primary', () => {
        const verdict = verdictOf(base(), arm({ [PRIMARY]: 100, [GUARD]: 1000 }), options);
        expect(isCandidate(verdict)).toBe(false);
    });

    it('reads the harm at the Bonferroni level, the primary at 95%', () => {
        const verdict = verdictOf(base(), arm({ [PRIMARY]: 130, [GUARD]: 1000 }), options);
        expect(verdict.family).toBe(2);
        expect(verdict.level).toBeCloseTo(1 - 0.05 / 2, 10);
    });

    it('makes a candidate a winner only when it is still better on seeds 17-32', () => {
        const [still, gone] = [
            verdictOf(base(17), arm({ [PRIMARY]: 130, [GUARD]: 1000 }, 17), options),
            verdictOf(base(17), arm({ [PRIMARY]: 100, [GUARD]: 1000 }, 17), options),
        ];
        expect(isWinner(still)).toBe(true);
        expect(isWinner(gone)).toBe(false);
        expect(isWinner(null)).toBe(false);
    });

    it('names the winner with the largest confirmed effect', () => {
        const result = (/** @type {number} */ value, /** @type {number | null} */ effect) => ({
            value,
            winner: effect !== null,
            confirm: effect === null ? null : { primary: { effect } },
        });
        expect(bestWinner(/** @type {any} */ ([result(1, 0.1), result(2, 0.3), result(3, null)]))).toBe(2);
        expect(bestWinner(/** @type {any} */ ([result(3, null)]))).toBeNull();
    });
});

describe('runSweep', () => {
    /** @param {import('../scripts/lib/sweep-run.mjs').EvalSpec} spec */
    const fakeEval = async (spec) => {
        const first = spec.seedOffset + 1;
        const value = spec.config.foodPatchRegrow;
        if (value === undefined) {
            return base(first);
        }
        const levels = value > 0.0005 ? { [PRIMARY]: 130, [GUARD]: 1000 } : { [PRIMARY]: 70, [GUARD]: 1000 };
        return report(levels, { firstSeed: first, config: { maxAgents: 100, foodPatchRegrow: value } });
    };

    it('runs the default and each value on seeds 1-16, then confirms only the candidates on 17-32', async () => {
        const calls = /** @type {string[]} */ ([]);
        const file = await runSweep(
            { ...plan, values: [0.0006, 0.0004], date: '2026-12-05' },
            { evalRun: (spec) => (calls.push(`${spec.label}@${spec.seedOffset}`), fakeEval(spec)) },
        );
        expect(calls).toEqual([
            'default@0',
            'foodPatchRegrow-0.0006@0',
            'default@16',
            'foodPatchRegrow-0.0006@16',
            'foodPatchRegrow-0.0004@0',
        ]);
        expect(file.winner).toBe(0.0006);
        expect(file.results.map((/** @type {any} */ r) => [r.candidate, r.winner])).toEqual([
            [true, true],
            [false, false],
        ]);
    });

    it('writes the sweep file shape: report paths and verdicts for both seed sets', async () => {
        const file = await runSweep({ ...plan, date: '2026-12-05' }, { evalRun: fakeEval });
        expect(Object.keys(file)).toEqual([
            'version',
            'date',
            'key',
            'default',
            'values',
            'primary',
            'policy',
            'ticks',
            'seedSets',
            'baseline',
            'results',
            'winner',
        ]);
        expect(file.default).toBe(0.0005);
        expect(file.seedSets).toEqual({
            explore: { seedOffset: 0, seeds: 16 },
            confirm: { seedOffset: 16, seeds: 16 },
        });
        expect(file.baseline.explore).toBe('evals/results/sweep-foodPatchRegrow-2026-12-05/default-s1-16.json');
        expect(file.baseline.confirm).toBe('evals/results/sweep-foodPatchRegrow-2026-12-05/default-s17-32.json');
        const [result] = file.results;
        expect(result.reports.confirm).toContain('-s17-32.json');
        expect(result.explore.primary.verdict).toBe('better');
        expect(result.confirm.primary.verdict).toBe('better');
        expect(sweepPath('k', 'd')).toBe('evals/sweeps/k-d.json');
        expect(sweepFile({ ...plan, date: 'd', baseline: file.baseline, results: [] }).winner).toBeNull();
    });
});

describe('the command line', () => {
    it('parses the flags and defaults to 16 seeds of 200000 ticks on the live policy', () => {
        const args = parseArgs(['--key', 'foodPatchRegrow', '--values', '0.0004,0.0006', '--primary', PRIMARY]);
        expect(args).toMatchObject({
            key: 'foodPatchRegrow',
            values: [0.0004, 0.0006],
            seeds: 16,
            ticks: 200000,
            propose: false,
        });
        expect(parseArgs(['--from', 'a.json', '--propose']).from).toBe('a.json');
    });

    it('refuses missing flags, an unknown flag and --from without --propose', () => {
        expect(() => parseArgs(['--key', 'k'])).toThrow('required');
        expect(() => parseArgs(['--bogus'])).toThrow('unknown argument');
        expect(() => parseArgs(['--from', 'a.json'])).toThrow('--propose');
        expect(() => parseArgs(['--key', 'k', '--values', 'x', '--primary', 'p'])).toThrow('not a number');
    });

    it('prints the refusals and exits 2 without running an eval', async () => {
        const out = /** @type {string[]} */ ([]);
        const code = await main(['--key', 'rayCount', '--values', '8', '--primary', PRIMARY], {
            print: (line) => out.push(line),
            evalRun: () => Promise.reject(new Error('must not run')),
            proposeDeps: /** @type {any} */ ({ today: '2026-12-05' }),
        });
        expect(code).toBe(2);
        expect(out[0]).toContain('changes the brain layout');
    });

    it('runs, writes the sweep file and proposes nothing without --propose', async () => {
        const written = /** @type {string[]} */ ([]);
        const out = /** @type {string[]} */ ([]);
        const code = await main(['--key', 'foodPatchRegrow', '--values', '0.0006', '--primary', PRIMARY], {
            print: (line) => out.push(line),
            write: (path) => written.push(path),
            evalRun: async (spec) =>
                spec.config.foodPatchRegrow === undefined
                    ? base(spec.seedOffset + 1)
                    : arm({ [PRIMARY]: 130, [GUARD]: 1000 }, spec.seedOffset + 1),
            proposeDeps: /** @type {any} */ ({ today: '2026-12-05' }),
        });
        expect(code).toBe(0);
        expect(written).toEqual(['evals/sweeps/foodPatchRegrow-2026-12-05.json']);
        expect(out.at(-1)).toContain('winner: 0.0006');
    });

    it('says so when no value is a candidate', async () => {
        const out = /** @type {string[]} */ ([]);
        await main(['--key', 'foodPatchRegrow', '--values', '0.0006', '--primary', PRIMARY], {
            print: (line) => out.push(line),
            write: () => {},
            evalRun: async (spec) => arm(BASE, spec.seedOffset + 1),
            proposeDeps: /** @type {any} */ ({ today: '2026-12-05' }),
        });
        expect(out.at(-1)).toContain('winner: none');
    });

    it('reads every flag, and a flag without a value is refused', () => {
        const args = parseArgs([
            '--key',
            'k',
            '--values',
            '1',
            '--primary',
            'p',
            '--policy',
            'x',
            '--seeds',
            '16',
            '--ticks',
            '5',
            '--workers',
            '2',
        ]);
        expect(args).toMatchObject({ policy: 'x', seeds: 16, ticks: 5, workers: 2 });
        expect(() => parseArgs(['--key'])).toThrow('needs a value');
    });

    it('reads a sweep file from disk and prints to the console by default', async () => {
        const path = join(mkdtempSync(join(tmpdir(), 'sweep-test-')), 'f.json');
        writeFileSync(path, JSON.stringify({ key: 'k', winner: null }));
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        const print = vi.fn();
        const code = await main(['--from', path, '--propose'], {
            proposeDeps: /** @type {any} */ ({ today: 'd', print }),
        });
        expect(code).toBe(0);
        expect(print).toHaveBeenCalledWith(expect.stringContaining('no winner'));
        expect(log).not.toHaveBeenCalled();
        await main(['--key', 'rayCount', '--values', '8', '--primary', PRIMARY], {
            proposeDeps: /** @type {any} */ ({ today: 'd' }),
        });
        expect(log).toHaveBeenCalled();
        log.mockRestore();
    });
});

describe('evals/sweep-plan.json', () => {
    const planFile = JSON.parse(readFileSync('evals/sweep-plan.json', 'utf8'));

    it('lists entries the sweep accepts: real keys, no layout key, registered primaries', () => {
        expect(planFile.length).toBeGreaterThan(0);
        for (const entry of planFile) {
            expect(Object.keys(entry).sort()).toEqual(['key', 'primary', 'values']);
            const problems = sweepProblems({
                ...entry,
                policy: 'map-elites-v6',
                ticks: SWEEP_TICKS,
                seeds: SWEEP_SEEDS,
            });
            expect(problems, entry.key).toEqual([]);
        }
        expect(new Set(planFile.map((/** @type {{key: string}} */ e) => e.key)).size).toBe(planFile.length);
    });
});
