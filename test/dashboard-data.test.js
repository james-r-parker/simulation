import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { main } from '../scripts/dashboard-data.mjs';
import { buildDashboard, mergeMarkers, splitSegments } from '../scripts/lib/dashboard.mjs';
import { appendLine, historyLine } from '../scripts/lib/history.mjs';
import { report } from './fixtures/history-report.mjs';

const FOOD = 'eval.food_energy_per_1k';

/**
 * @param {{sha: string, seeds?: number, level?: number, config?: Record<string, unknown>, date: string}[]} runs nightly runs
 * @returns {string} a history file's text
 */
function history(runs) {
    return runs.reduce(
        (text, { date, level = 10, ...over }) => appendLine(text, historyLine(report({ [FOOD]: level }, over), date)),
        '',
    );
}

const RUNS = [
    { sha: 'a1', date: '2026-12-01' },
    { sha: 'a1', date: '2026-12-01', seeds: 32 },
    { sha: 'b2', date: '2026-12-02' },
    { sha: 'b2', date: '2026-12-02', seeds: 32 },
    { sha: 'c3', date: '2026-12-03', config: { maxAgents: 90 } },
    { sha: 'c3', date: '2026-12-03', seeds: 32 },
];

describe('splitSegments', () => {
    it('keeps the 16- and 32-seed lanes apart and ends a segment on a new config', () => {
        const lines = history(RUNS)
            .trim()
            .split('\n')
            .map((l) => JSON.parse(l));
        const segments = splitSegments(lines);
        expect(segments.map((s) => s.map((l) => `${l.seeds}:${l.sha}`))).toEqual([
            ['16:a1', '16:b2'],
            ['32:a1', '32:b2', '32:c3'],
            ['16:c3'],
        ]);
    });
});

describe('buildDashboard', () => {
    const lines = history(RUNS)
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l));
    const ledger = [
        { id: 'E2', date: '2026-12-02', hypothesis: 'h', effect: 'better', outcome: 'adopted' },
        { id: 'E3', date: '2026-12-02', hypothesis: 'g', effect: 'worse' },
    ];
    const retros = [
        { id: 'R2', date: '2026-12-05' },
        { id: 'R10', date: '2026-12-09' },
    ];
    const mergeLog = '2026-12-03\tabc1234\tMerge pull request #9 from x/y\n2026-12-02\tdef5678\tfeat: not a merge';
    const data = buildDashboard({ lines, ledger, retros, mergeLog, generated: '2026-12-04' });

    it('has the segments, one series per metric and segment, the markers and the newest retro', () => {
        expect(Object.keys(data)).toEqual([
            'version',
            'generated',
            'segments',
            'metrics',
            'experiments',
            'merges',
            'retro',
        ]);
        expect(data.segments).toHaveLength(3);
        expect(data.segments[1]).toMatchObject({ policy: 'map-elites-v6', seeds: 32, from: '2026-12-01', shas: 3 });
        expect(data.metrics[FOOD].map((/** @type {any} */ s) => [s.segment, s.points.length])).toEqual([
            [0, 2],
            [1, 3],
            [2, 1],
        ]);
        expect(Object.keys(data.metrics[FOOD][0].points[0])).toEqual(['date', 'sha', 'mean', 'low', 'high']);
        expect(data.experiments).toEqual([
            { id: 'E2', date: '2026-12-02', hypothesis: 'h', effect: 'better', outcome: 'adopted' },
            { id: 'E3', date: '2026-12-02', hypothesis: 'g', effect: 'worse', outcome: null },
        ]);
        expect(data.merges).toEqual([{ date: '2026-12-03', sha: 'abc1234', title: 'Merge pull request #9 from x/y' }]);
        expect(data.retro.id).toBe('R10');
    });

    it('does not carry the per-seed values', () => {
        expect(JSON.stringify(data)).not.toContain('"values"');
    });

    it('has no retro when there is none, and no merges from an empty log', () => {
        const empty = buildDashboard({ lines: [], ledger: [], retros: [], mergeLog: '', generated: 'd' });
        expect(empty).toMatchObject({ segments: [], metrics: {}, merges: [], retro: null });
        expect(mergeMarkers('')).toEqual([]);
    });
});

describe('npm run dashboard data', () => {
    let root = '';
    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), 'dashboard-'));
        mkdirSync(join(root, 'evals', 'ledger'), { recursive: true });
        writeFileSync(
            join(root, 'evals', 'ledger', 'E1.json'),
            JSON.stringify({ id: 'E1', date: '2026-12-02', hypothesis: 'h' }),
        );
    });
    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('reads a history file given as a path and writes data.json under evals/dashboard', () => {
        const file = join(root, 'history.jsonl');
        writeFileSync(file, history(RUNS));
        const lines = /** @type {string[]} */ ([]);
        const git = () => {
            throw new Error('no origin/main');
        };
        expect(main([file, '--root', root], { git, today: '2026-12-04', print: (l) => lines.push(l) })).toBe(0);
        const data = JSON.parse(readFileSync(join(root, 'evals', 'dashboard', 'data.json'), 'utf8'));
        expect(data.generated).toBe('2026-12-04');
        expect(data.experiments.map((/** @type {any} */ e) => e.id)).toEqual(['E1']);
        expect(lines.at(-1)).toContain(
            'read ' + file + ' (6 lines), 1 ledger entries, 0 retros; 1 metrics in 3 segments',
        );
    });

    it('writes to the path --out names', () => {
        const file = join(root, 'history.jsonl');
        writeFileSync(file, history(RUNS));
        const out = join(root, 'elsewhere', 'data.json');
        expect(main([file, '--root', root, '--out', out], { git: () => '', print: () => {} })).toBe(0);
        expect(JSON.parse(readFileSync(out, 'utf8')).version).toBe(1);
    });

    it('defaults to origin/eval-history through git show', () => {
        /** @type {string[][]} */
        const asked = [];
        const git = (/** @type {string[]} */ args) => {
            asked.push(args);
            return args[0] === 'show' ? history(RUNS) : '';
        };
        expect(main(['--root', root], { git, print: () => {} })).toBe(0);
        expect(asked[0]).toEqual(['show', 'origin/eval-history:evals/history.jsonl']);
    });

    it('names a retro file that is not JSON', () => {
        mkdirSync(join(root, 'evals', 'retros'));
        writeFileSync(join(root, 'evals', 'retros', 'R3.json'), '{oops');
        const file = join(root, 'history.jsonl');
        writeFileSync(file, history(RUNS));
        expect(() => main([file, '--root', root], { git: () => '', print: () => {} })).toThrow(/R3\.json: /);
    });

    it('refuses an unknown flag and a malformed history line naming the line', () => {
        expect(() => main(['--nope'])).toThrow('unknown or incomplete argument --nope');
        const file = join(root, 'bad.jsonl');
        writeFileSync(file, '{"date":"x"}\n');
        expect(() => main([file, '--root', root], { print: () => {} })).toThrow('history line 1: missing field');
    });
});
