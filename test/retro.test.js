import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { main } from '../scripts/retro.mjs';
import { collectPrs, collectRuns } from '../scripts/lib/retro-collect.mjs';
import {
    builtPhases,
    gateFailureRates,
    measurementAdherence,
    nextRetroNumber,
    predictionBeforeResult,
    predictionHitRate,
    retroDue,
} from '../scripts/lib/retro.mjs';

const entry = (/** @type {string} */ id, /** @type {Record<string, any>} */ more = {}) => ({ id, ...more });

describe('predictionHitRate', () => {
    it('counts entries with predicted whose every verdict matched, and ignores the rest', () => {
        const ledger = [
            entry('E1', { predicted: { a: 'better' }, verdicts: { a: 'better' } }),
            entry('E2', { predicted: { a: 'better', b: 'worse' }, verdicts: { a: 'better', b: 'no-difference' } }),
            entry('E3', { predicted: { a: 'better' }, verdicts: {} }),
            entry('E4', { verdicts: { a: 'better' } }),
        ];
        expect(predictionHitRate(ledger)).toEqual({ entries: 3, hits: 1, rate: 1 / 3, missed: ['E2', 'E3'] });
    });

    it('has no rate over no predictions', () => {
        expect(predictionHitRate([entry('E1')]).rate).toBeNull();
    });
});

describe('gateFailureRates', () => {
    const row = (/** @type {string} */ gate, /** @type {any} */ status) => ({ gate, status, seconds: 1 });

    it('divides failures by the runs that were not skipped, per gate', () => {
        const rates = gateFailureRates([
            { runId: '1', gates: [row('lint', 'failed'), row('build', 'passed')] },
            { runId: '2', gates: [row('lint', 'passed'), row('build', 'skipped')] },
            { runId: '3', gates: [row('lint', 'skipped'), row('build', 'skipped')] },
        ]);
        expect(rates.gates.lint).toEqual({ failed: 1, passed: 1, skipped: 1, rate: 0.5 });
        expect(rates.gates.build).toEqual({ failed: 0, passed: 1, skipped: 2, rate: 0 });
    });

    it('has no rate for a gate that only ever skipped, and counts missing artifacts', () => {
        const rates = gateFailureRates([
            { runId: '7', gates: [row('mutation', 'skipped')] },
            { runId: '8', gates: null },
            { runId: '9', gates: null },
        ]);
        expect(rates.gates.mutation.rate).toBeNull();
        expect(rates).toMatchObject({ runs: 3, missing: 2, missingRuns: ['8', '9'] });
    });
});

describe('skill adherence', () => {
    it('counts entries whose prediction was written before the result', () => {
        const at = (/** @type {string} */ p, /** @type {string | undefined} */ r) => ({
            predicted: { a: 'better' },
            predictionAt: p,
            resultAt: r,
        });
        const got = predictionBeforeResult([
            entry('E1', at('2026-12-01T10:00Z', '2026-12-01T12:00Z')),
            entry('E2', at('2026-12-01T12:00Z', '2026-12-01T12:00Z')),
            entry('E3', { predicted: { a: 'better' }, resultAt: '2026-12-01T12:00Z' }),
            entry('E4', at('2026-12-01T10:00Z', undefined)),
            entry('E5', { resultAt: '2026-12-01T12:00Z' }),
        ]);
        expect(got).toEqual({ considered: 3, adherent: 1, rate: 1 / 3, late: ['E2', 'E3'] });
    });

    it('counts a built phase with real Targets as adherent only when the body holds a measurement', () => {
        const built = (/** @type {string | null} */ targets) => [{ heading: 'Phase 1 (built)', targets }];
        const got = measurementAdherence([
            { number: 1, body: '## Measurements\n```\neval:compare ...\n```', built: built('eval.alarm_rate') },
            { number: 2, body: 'npm run bench: bench.step_ms@500 ok', built: built('bench.step_ms@500') },
            { number: 3, body: 'no numbers', built: built('eval.alarm_rate') },
            { number: 4, body: 'process only', built: built('none - process') },
            { number: 5, body: '', built: built(null) },
            { number: 6, body: '', built: [] },
        ]);
        expect(got).toEqual({ considered: 3, adherent: 2, rate: 2 / 3, without: [3] });
    });

    it('reads a built heading with no Targets line near it as unknown', () => {
        expect(builtPhases('+### Phase 4 - Y (built)\n+\n+text')).toEqual([
            { heading: 'Phase 4 - Y (built)', targets: null },
        ]);
    });

    it('reads the phases a diff marks built, with their Targets, and not ones that were already built', () => {
        const diff = [
            '@@ -10,4 +10,4 @@',
            '-### Phase 2 - Sweeps',
            '+### Phase 2 - Sweeps (built)',
            ' ',
            ' **Targets:** eval.food_energy_per_1k',
            '@@ -30,4 +30,4 @@',
            '-### Phase 1 - Nightly (built)',
            '+### Phase 1 - Nightly (built)',
            ' ',
            ' **Targets:** none - process',
            '+### Phase 3 - Retro (built)',
            '+',
            '+**Targets:** none - process',
        ].join('\n');
        expect(builtPhases(diff)).toEqual([
            { heading: 'Phase 2 - Sweeps (built)', targets: 'eval.food_energy_per_1k' },
            { heading: 'Phase 3 - Retro (built)', targets: 'none - process' },
        ]);
    });
});

describe('retro numbering and the due rule', () => {
    it('takes the next number after the highest present', () => {
        expect(nextRetroNumber([])).toBe(1);
        expect(nextRetroNumber(['R2.json', 'R10.json', 'notes.md'])).toBe(11);
    });

    it('is due at five ledger entries newer than the newest retro, all of them before the first', () => {
        const ledger = ['E1', 'E2', 'E3', 'E4', 'E5', 'E6'].map((id) => entry(id));
        expect(retroDue(ledger, [])).toEqual({ newer: 6, due: true, since: 0 });
        expect(retroDue(ledger, [{ ledgerHigh: 2 }])).toEqual({ newer: 4, due: false, since: 2 });
        expect(retroDue(ledger, [{ ledgerHigh: 1 }, { ledgerHigh: 6 }]).newer).toBe(0);
    });
});

/**
 * @param {Record<string, string>} gates run id to the gates.json text, absent for a missing artifact
 * @returns {{gh: (args: string[]) => string, tempDir: () => string, readFile: (path: string) => string, downloads: string[]}}
 *   fake deps over a fixed state
 */
function fakeDeps(gates) {
    const downloads = /** @type {string[]} */ ([]);
    let dir = '';
    return {
        downloads,
        tempDir: () => `/fake/${downloads.length}`,
        readFile: (path) => {
            const id = downloads[Number(/\/fake\/(\d+)\//.exec(path)?.[1])];
            return gates[id];
        },
        gh: (args) => {
            dir = args.join(' ');
            if (args[0] === 'run' && args[1] === 'list') {
                return JSON.stringify([{ databaseId: 11 }, { databaseId: 12 }]);
            }
            if (args[0] === 'run' && args[1] === 'download') {
                if (gates[args[2]] === undefined) {
                    throw new Error('no artifact');
                }
                downloads.push(args[2]);
                return '';
            }
            if (args[0] === 'pr' && args[1] === 'list') {
                return JSON.stringify([
                    { number: 5, body: 'eval:compare table', files: [{ path: 'docs/designs/x.md' }] },
                    { number: 6, body: null, files: [{ path: 'js/a.js' }] },
                ]);
            }
            if (args[0] === 'pr' && args[1] === 'diff') {
                return '+### Phase 1 - X (built)\n+\n+**Targets:** eval.alarm_rate\n';
            }
            throw new Error(`unexpected gh ${dir}`);
        },
    };
}

describe('collectors', () => {
    it('reads each run artifact and marks an unreadable one missing', () => {
        const gates = JSON.stringify({ gates: [{ gate: 'lint', status: 'passed', seconds: 1 }] });
        const deps = fakeDeps({ 11: gates });
        const runs = collectRuns(deps);
        expect(runs).toEqual([
            { runId: '11', gates: [{ gate: 'lint', status: 'passed', seconds: 1 }] },
            { runId: '12', gates: null },
        ]);
    });

    it('reads the diff only of a pull request that changes a design doc', () => {
        const prs = collectPrs(fakeDeps({}));
        expect(prs).toEqual([
            {
                number: 5,
                body: 'eval:compare table',
                built: [{ heading: 'Phase 1 - X (built)', targets: 'eval.alarm_rate' }],
            },
            { number: 6, body: '', built: [] },
        ]);
    });
});

describe('npm run retro', () => {
    let root = '';
    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), 'retro-'));
        mkdirSync(join(root, 'evals', 'ledger'), { recursive: true });
        const record = { predicted: { m: 'better' }, verdicts: { m: 'better' }, predictionAt: '2026-12-01T10:00Z' };
        for (const id of ['E1', 'E2']) {
            writeFileSync(
                join(root, 'evals', 'ledger', `${id}.json`),
                JSON.stringify({ id, ...record, resultAt: '2026-12-01T11:00Z' }),
            );
        }
    });
    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('writes R1 from the fixtures, then R2 on the next run, and prints what it read', () => {
        const lines = /** @type {string[]} */ ([]);
        const given = { ...fakeDeps({}), today: '2026-12-05', print: (/** @type {string} */ l) => lines.push(l) };
        expect(main(['--root', root], given)).toBe(0);
        const retro = JSON.parse(readFileSync(join(root, 'evals', 'retros', 'R1.json'), 'utf8'));
        expect(retro).toMatchObject({
            id: 'R1',
            date: '2026-12-05',
            ledgerHigh: 2,
            predictionHitRate: { entries: 2, hits: 2, rate: 1 },
            gateFailureRates: { runs: 2, missing: 2 },
            skillAdherence: { measurements: { considered: 1, adherent: 1 } },
        });
        expect(lines[0]).toContain('2 ledger entries, 2 check runs (2 without a gates artifact)');
        main(['--root', root], given);
        expect(readFileSync(join(root, 'evals', 'retros', 'R2.json'), 'utf8')).toContain('"id": "R2"');
    });

    it('--due reports whether five entries are newer than the newest retro', () => {
        const lines = /** @type {string[]} */ ([]);
        expect(main(['--due', '--root', root], { print: (l) => lines.push(l) })).toBe(3);
        expect(lines[0]).toBe('2 ledger entries newer than E0: not due');
    });

    it('--due exits 0 once five entries are newer than the newest retro', () => {
        for (const id of ['E3', 'E4', 'E5', 'E6', 'E7']) {
            writeFileSync(join(root, 'evals', 'ledger', `${id}.json`), JSON.stringify({ id }));
        }
        const lines = /** @type {string[]} */ ([]);
        expect(main(['--due', '--root', root], { print: (l) => lines.push(l) })).toBe(0);
        expect(lines[0]).toBe('7 ledger entries newer than E0: retro due');
    });

    it('names the retro file that is not JSON', () => {
        mkdirSync(join(root, 'evals', 'retros'));
        writeFileSync(join(root, 'evals', 'retros', 'R1.json'), '{oops');
        expect(() => main(['--due', '--root', root], { print: () => {} })).toThrow(/R1\.json: /);
    });

    it('refuses an unknown flag and a flag with no value', () => {
        expect(() => main(['--nope'])).toThrow('unknown argument: --nope');
        expect(() => main(['--root'])).toThrow('--root needs a value');
    });
});
