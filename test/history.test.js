import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { RECORDED, main } from '../scripts/history-append.mjs';
import {
    alreadyRecorded,
    appendLine,
    currentSegments,
    historyLine,
    metricLine,
    newestSegment,
    parseHistory,
    segmentKey,
} from '../scripts/lib/history.mjs';
import { report } from './fixtures/history-report.mjs';

const DATE = '2026-12-02';

describe('historyLine', () => {
    it('holds the run fields, the per-seed values and each metric mean with its interval', () => {
        const line = historyLine(report({ 'eval.population_mean': 2, 'eval.diversity': 1 }, { sha: 'abc' }), DATE);
        expect(line).toMatchObject({ date: DATE, sha: 'abc', policy: 'map-elites-v6', seeds: 16, ticks: 200000 });
        expect(line.seedList).toHaveLength(16);
        expect(Object.keys(line.metrics)).toEqual(['eval.diversity', 'eval.population_mean']);
        const a = line.metrics['eval.diversity'];
        expect(a.values).toHaveLength(16);
        expect(a.mean).toBeCloseTo(a.values.reduce((/** @type {number} */ s, v) => s + (v ?? 0), 0) / 16);
        expect(a.low).toBeLessThan(/** @type {number} */ (a.mean));
        expect(a.high).toBeGreaterThan(/** @type {number} */ (a.mean));
    });

    it('survives a JSON round trip unchanged', () => {
        const line = historyLine(report({ 'eval.diversity': 1, 'eval.smoke_escapes': null }), DATE);
        expect(parseHistory(appendLine('', line))).toEqual([line]);
    });

    it('refuses a malformed date and an invalid report, naming the field', () => {
        expect(() => historyLine(report({ 'eval.diversity': 1 }), '2026-12')).toThrow(/date/);
        expect(() => historyLine({ ...report({ 'eval.diversity': 1 }), sha: '' }, DATE)).toThrow(/sha/);
    });
});

describe('historyLine pooled metrics', () => {
    it('keeps the pooled cells and the ratio-of-sums mean, with no interval', () => {
        const base = report({ 'eval.diversity': 1 });
        /** @type {{num: number, den: number}[]} */
        const pooled = base.seeds.map((/** @type {number} */ seed) => ({ num: seed, den: 2 * seed + 1 }));
        const values = pooled.map((c) => c.num / c.den);
        const sum = (/** @type {'num' | 'den'} */ k) => pooled.reduce((a, c) => a + c[k], 0);
        base.metrics['eval.diversity'] = {
            ...base.metrics['eval.diversity'],
            values,
            mean: sum('num') / sum('den'),
            pooled,
        };
        const line = historyLine(base, DATE).metrics['eval.diversity'];
        expect(line).toEqual({ values, mean: sum('num') / sum('den'), low: null, high: null, pooled });
    });
});

describe('metricLine', () => {
    it('gives a null mean with no values and a null interval with one', () => {
        expect(metricLine([null, null])).toEqual({ values: [null, null], mean: null, low: null, high: null });
        expect(metricLine([null, 3])).toEqual({ values: [null, 3], mean: 3, low: null, high: null });
    });

    it('reads the mean over the non-null values only', () => {
        expect(metricLine([1, null, 3]).mean).toBe(2);
    });
});

describe('parseHistory', () => {
    it('skips blank lines and names the line of a bad one', () => {
        const good = JSON.stringify(historyLine(report({ 'eval.diversity': 1 }), DATE));
        expect(parseHistory(`${good}\n\n${good}\n`)).toHaveLength(2);
        expect(() => parseHistory(`${good}\n{nope`)).toThrow(/line 2: not JSON/);
        expect(() => parseHistory(`${good}\n{"date":"x"}`)).toThrow(/line 2: missing field sha/);
    });
});

describe('segments', () => {
    const at = (/** @type {string} */ sha, /** @type {Record<string, any>} */ over = {}) =>
        historyLine(report({ 'eval.diversity': 1 }, { sha, ...over }), DATE);

    it.each([
        ['policy', { policy: 'other' }],
        ['config', { config: { maxAgents: 200 } }],
        ['seeds', { seeds: 32 }],
        ['ticks', { ticks: 100000 }],
        ['seed list', { firstSeed: 101 }],
    ])('starts a new segment when the %s changes', (_field, over) => {
        const lines = [at('a'), at('b'), at('c', over)];
        expect(segmentKey(lines[2])).not.toBe(segmentKey(lines[1]));
        expect(newestSegment(lines).map((l) => l.sha)).toEqual(['c']);
    });

    it('keeps one segment across shas with the same fields', () => {
        expect(newestSegment([at('a'), at('b'), at('c')]).map((l) => l.sha)).toEqual(['a', 'b', 'c']);
    });

    it('ends a segment at a line of another key in its lane, so a reverted config starts afresh', () => {
        const lines = [at('a'), at('b', { config: { maxAgents: 200 } }), at('c')];
        expect(newestSegment(lines).map((l) => l.sha)).toEqual(['c']);
        expect(newestSegment(lines, segmentKey(lines[1]))).toEqual([]);
    });

    it('lets the 16- and 32-seed runs interleave without breaking each other', () => {
        const lines = [at('a'), at('a', { seeds: 32 }), at('b'), at('b', { seeds: 32 }), at('c')];
        expect(newestSegment(lines).map((l) => l.sha)).toEqual(['a', 'b', 'c']);
        expect(newestSegment(lines, segmentKey(lines[1])).map((l) => l.sha)).toEqual(['a', 'b']);
        expect(currentSegments(lines).map((seg) => seg.map((l) => `${l.sha}${l.seeds}`))).toEqual([
            ['a16', 'b16', 'c16'],
            ['a32', 'b32'],
        ]);
    });

    it('names a consecutive seed list by its span and any other by a hash', () => {
        expect(segmentKey(at('a'))).toBe(
            'policy=map-elites-v6 configHash=' + at('a').configHash + ' seeds=16 ticks=200000 seedList=1-16',
        );
        const odd = { ...at('a'), seedList: [3, 1, 2] };
        expect(segmentKey(odd)).toMatch(/seedList=#\S+$/);
    });

    it('is empty for an empty history', () => {
        expect(newestSegment([])).toEqual([]);
    });
});

describe('alreadyRecorded', () => {
    it('matches on sha, policy and seed count, so the 16- and 32-seed runs of one night both record', () => {
        const lines = [historyLine(report({ 'eval.diversity': 1 }, { sha: 'abc' }), DATE)];
        expect(alreadyRecorded(lines, { sha: 'abc', policy: 'map-elites-v6', seeds: 16 })).toBe(true);
        expect(alreadyRecorded(lines, { sha: 'abc', policy: 'map-elites-v6', seeds: 32 })).toBe(false);
        expect(alreadyRecorded(lines, { sha: 'def', policy: 'map-elites-v6', seeds: 16 })).toBe(false);
    });
});

describe('appendLine', () => {
    it('adds a newline to a file that lacks one before appending', () => {
        const line = historyLine(report({ 'eval.diversity': 1 }), DATE);
        expect(appendLine('x', line).startsWith('x\n')).toBe(true);
        expect(appendLine('', line).endsWith('}\n')).toBe(true);
    });
});

describe('history-append CLI', () => {
    const dir = mkdtempSync(join(tmpdir(), 'history-'));
    const out = (/** @type {string[]} */ lines) => ({
        print: (/** @type {string} */ t) => lines.push(t),
        today: () => DATE,
    });

    it('appends a report, then --check reports it recorded (exit 3) and another seed count not', () => {
        const file = join(dir, 'report.json');
        const history = join(dir, 'history.jsonl');
        writeFileSync(file, JSON.stringify(report({ 'eval.diversity': 1 }, { sha: 'abc' })));
        /** @type {string[]} */
        const printed = [];
        expect(main(['--report', file, '--history', history], out(printed))).toBe(0);
        expect(printed[0]).toMatch(/wrote line 1 of/);
        expect(parseHistory(readFileSync(history, 'utf8'))[0].date).toBe(DATE);
        const check = ['--check', '--sha', 'abc', '--policy', 'map-elites-v6', '--history', history];
        expect(main([...check, '--seeds', '16'], out([]))).toBe(RECORDED);
        expect(main([...check, '--seeds', '32'], out([]))).toBe(0);
    });

    it('prints to the console by default', () => {
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        main(['--check', '--sha', 'x', '--policy', 'p', '--seeds', '16', '--history', join(dir, 'none.jsonl')]);
        expect(log).toHaveBeenCalledWith(expect.stringMatching(/x p 16 seeds not recorded$/));
        const file = join(dir, 'today.json');
        const history = join(dir, 'today.jsonl');
        writeFileSync(file, JSON.stringify(report({ 'eval.diversity': 1 })));
        main(['--report', file, '--history', history]);
        expect(parseHistory(readFileSync(history, 'utf8'))[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        log.mockRestore();
    });

    it('fails loudly on a missing report, an unreadable file or an unknown flag', () => {
        const history = join(dir, 'none.jsonl');
        expect(() => main(['--history', history], out([]))).toThrow(/--report is required/);
        expect(() => main(['--report', join(dir, 'missing.json'), '--history', history], out([]))).toThrow(
            /cannot read/,
        );
        expect(() => main(['--bogus'], out([]))).toThrow(/unknown or incomplete argument --bogus/);
        expect(() => main(['--check', '--history', history], out([]))).toThrow(/--check needs/);
    });
});
