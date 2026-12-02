import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appendLine, historyLine, segmentKey } from '../scripts/lib/history.mjs';
import { main, runGh } from '../scripts/trend.mjs';
import { issueBody, issueTitle, planIssues, rangeMarker } from '../scripts/lib/trend-issues.mjs';
import { asReport, detectTrends, distinctShas, segmentTrends, trendFamily } from '../scripts/lib/trend.mjs';
import { report } from './fixtures/history-report.mjs';

const FOOD = 'eval.food_energy_per_1k';
const LIFE = 'eval.fed_median_lifespan';
const SPEC = 'eval.spec_effective'; // verified, higher is better, minSeedsFor 32

/**
 * @param {string} sha the line's sha
 * @param {Record<string, number | null>} levels each metric's level
 * @param {Record<string, any>} [over] report fields
 * @returns {import('../scripts/lib/history.mjs').HistoryLine} a history line
 */
const at = (sha, levels, over = {}) => historyLine(report(levels, { sha, ...over }), '2026-12-02');

/**
 * @param {number[]} foods FOOD's level at each successive sha
 * @param {Record<string, any>} [over] report fields
 * @returns {import('../scripts/lib/history.mjs').HistoryLine[]} one line per sha, LIFE steady at 10
 */
const run = (foods, over) => foods.map((food, i) => at(`s${i}`, { [FOOD]: food, [LIFE]: 10 }, over));

describe('trendFamily', () => {
    it('holds the verified headlines and guards whose minSeedsFor fits the seeds', () => {
        const at16 = trendFamily(16);
        expect(at16).toContain(FOOD);
        expect(at16).not.toContain('eval.hunter_catches_per_1k_settled'); // a guard, but 64 seeds
        expect(trendFamily(64)).toContain('eval.hunter_catches_per_1k_settled');
    });

    it('skips a 32-seed metric at 16 seeds and keeps it at 32', () => {
        expect(trendFamily(16, { names: [FOOD, SPEC] })).toEqual([FOOD]);
        expect(trendFamily(32, { names: [FOOD, SPEC] })).toEqual([FOOD, SPEC]);
    });

    it('drops an unverified or unknown metric', () => {
        expect(trendFamily(64, { names: [FOOD, 'eval.nope'] })).toEqual([FOOD]);
    });
});

describe('distinctShas', () => {
    it('keeps the newest line of a repeated sha, in order', () => {
        const lines = [at('a', { [FOOD]: 1 }), at('b', { [FOOD]: 1 }), at('a', { [FOOD]: 2 })];
        expect(distinctShas(lines).map((l) => `${l.sha}${l.metrics[FOOD].mean?.toFixed(0)}`)).toEqual(['b1', 'a2']);
    });
});

describe('segmentTrends', () => {
    it('flags a drift that persists over the newest two shas', () => {
        const result = segmentTrends(run([10, 10, 7, 7]));
        expect(result.flags.map((f) => f.metric)).toEqual([FOOD]);
        expect(result.flags[0]).toMatchObject({ first: 's0', previous: 's2', newest: 's3', seeds: 16 });
        expect(result.level).toBeCloseTo(1 - 0.05 / result.family.length);
    });

    it('does not flag a one-sha blip, whether it is the newest sha or recovered from', () => {
        expect(segmentTrends(run([10, 10, 10, 7])).flags).toEqual([]);
        expect(segmentTrends(run([10, 10, 7, 10])).flags).toEqual([]);
    });

    it('does not flag an improvement', () => {
        expect(segmentTrends(run([10, 10, 13, 13])).flags).toEqual([]);
    });

    it('reports nothing with fewer than three distinct shas', () => {
        const result = segmentTrends([...run([10, 7]), at('s1', { [FOOD]: 7, [LIFE]: 10 })]);
        expect(result).toMatchObject({ flags: [], skipped: '2 distinct shas, need 3' });
    });

    it('judges a 32-seed metric in a 32-seed segment only', () => {
        const lines = (/** @type {number} */ seeds) =>
            [10, 10, 7, 7].map((v, i) => at(`s${i}`, { [SPEC]: v, [FOOD]: 10 }, { seeds }));
        const family = (/** @type {number} */ seeds) => trendFamily(seeds, { names: [FOOD, SPEC] });
        expect(segmentTrends(lines(16), { family }).flags).toEqual([]);
        expect(segmentTrends(lines(32), { family }).flags.map((f) => f.metric)).toEqual([SPEC]);
    });
});

describe('detectTrends', () => {
    it('resets at a new segment, so a drift before a config change is not flagged', () => {
        const before = run([10, 10, 7, 7]);
        const after = run([7, 7, 7], { config: { maxAgents: 200 } }).map((l, i) => ({ ...l, sha: `t${i}` }));
        const [result] = detectTrends([...before, ...after]);
        expect(result.shas).toEqual(['t0', 't1', 't2']);
        expect(result.flags).toEqual([]);
    });

    it('reads each lane, so the 32-seed run is judged beside the 16-seed one', () => {
        const lines = [10, 10, 7, 7].flatMap((food, i) => [
            at(`s${i}`, { [FOOD]: food }),
            at(`s${i}`, { [FOOD]: 10 }, { seeds: 32 }),
        ]);
        expect(detectTrends(lines).map((r) => [r.seeds, r.flags.length])).toEqual([
            [16, 1],
            [32, 0],
        ]);
    });
});

describe('planIssues', () => {
    const [flag] = segmentTrends(run([10, 10, 7, 7])).flags;

    it('opens one issue per metric and segment, deduping a repeated flag', () => {
        const actions = planIssues([flag, flag], [], 'https://run/1');
        expect(actions).toHaveLength(1);
        expect(actions[0]).toMatchObject({ kind: 'create', title: issueTitle(flag) });
        expect(/** @type {{body: string}} */ (actions[0]).body).toContain('https://run/1');
        expect(/** @type {{body: string}} */ (actions[0]).body).toContain('s0..s3');
    });

    it('comments on the open issue only when the sha range is new', () => {
        const open = { number: 7, title: issueTitle(flag), text: 'older range' };
        expect(planIssues([flag], [open])).toEqual([expect.objectContaining({ kind: 'comment', number: 7 })]);
        const seen = { ...open, text: `body\n${rangeMarker(flag)}` };
        expect(planIssues([flag], [seen])).toEqual([{ kind: 'skip', number: 7, title: issueTitle(flag) }]);
    });

    it('opens a new issue for the same metric in another segment', () => {
        const other = { ...flag, segment: 'policy=x' };
        const open = { number: 7, title: issueTitle(flag), text: rangeMarker(flag) };
        expect(planIssues([other], [open])[0].kind).toBe('create');
    });
});

describe('trend CLI', () => {
    const dir = mkdtempSync(join(tmpdir(), 'trend-'));
    const history = join(dir, 'history.jsonl');
    writeFileSync(
        history,
        run([10, 10, 7, 7]).reduce((text, line) => appendLine(text, line), ''),
    );

    const quietIo = { print: () => {}, gh: runGh };

    it('opens an issue through gh, labelled eval-trend, with the run link', () => {
        /** @type {string[][]} */
        const calls = [];
        const gh = (/** @type {readonly string[]} */ args) => {
            calls.push([...args]);
            return args[1] === 'list' ? '[]' : 'https://github.com/o/r/issues/9\n';
        };
        expect(main(['--history', history, '--run-url', 'https://run/2'], { print: () => {}, gh })).toBe(0);
        expect(calls.map((c) => c.slice(0, 2).join(' '))).toEqual(['issue list', 'issue create']);
        expect(calls[1]).toEqual(
            expect.arrayContaining(['--label', 'eval-trend', '--title', `${FOOD} worse (${segmentKey(run([1])[0])})`]),
        );
        expect(calls[1].at(-1)).toContain('https://run/2');
    });

    it('comments on an open issue whose comments lack the range', () => {
        const title = `${FOOD} worse (${segmentKey(run([1])[0])})`;
        /** @type {string[][]} */
        const calls = [];
        const gh = (/** @type {readonly string[]} */ args) => {
            calls.push([...args]);
            return args[1] === 'list'
                ? JSON.stringify([{ number: 4, title, body: 'x', comments: [{ body: 'y' }] }])
                : '';
        };
        main(['--history', history], { print: () => {}, gh });
        expect(calls[1].slice(0, 3)).toEqual(['issue', 'comment', '4']);
    });

    it('fails loudly on an unreadable history or an unknown flag', () => {
        expect(() => main(['--history', join(dir, 'none.jsonl')], quietIo)).toThrow(/cannot read/);
        expect(() => main(['--bogus'], quietIo)).toThrow(/unknown or incomplete argument --bogus/);
    });
});

describe('trend edges', () => {
    it('skips a segment with no decision metric at its seed count', () => {
        expect(segmentTrends(run([10, 10, 7]), { family: () => [] }).skipped).toBe(
            'no verified decision metric at 16 seeds',
        );
    });

    it('compares a pooled metric by its cells', () => {
        const lines = run([10, 10, 7, 7]).map((line) => {
            const pooled = line.seedList.map((seed) => ({ num: line.metrics[FOOD].values[seed - 1] ?? 0, den: 1 }));
            return { ...line, metrics: { ...line.metrics, [FOOD]: { ...line.metrics[FOOD], pooled } } };
        });
        expect(asReport(lines[0], [FOOD]).metrics[FOOD].pooled).toHaveLength(16);
        expect(segmentTrends(lines).flags.map((f) => f.metric)).toEqual([FOOD]);
    });

    it('writes - for a missing number in the issue body', () => {
        const [flag] = segmentTrends(run([10, 10, 7, 7])).flags;
        const body = issueBody({ ...flag, effect: null, before: { mean: null, low: null, high: null } });
        expect(body).toContain('| s0 | first | - [-, -] |');
        expect(body).toContain('Effect at the newest sha: -.');
        expect(body).toContain('Run: (local)');
    });
});

describe('trend CLI with gh on the PATH', () => {
    const dir = mkdtempSync(join(tmpdir(), 'trend-gh-'));
    const history = join(dir, 'history.jsonl');
    const gh = join(dir, 'gh');
    writeFileSync(
        gh,
        '#!/bin/sh\n[ -n "$GH_FAIL" ] && { echo boom >&2; exit 1; }\n[ "$2" = list ] && { echo "[]"; exit 0; }\necho https://x/issues/1\n',
    );
    chmodSync(gh, 0o755);
    const path = process.env.PATH;
    beforeEach(() => {
        process.env.PATH = `${dir}:${path}`;
    });
    afterEach(() => {
        process.env.PATH = path;
        delete process.env.GH_FAIL;
        vi.restoreAllMocks();
    });

    it('runs gh, printing to the console by default', () => {
        writeFileSync(
            history,
            run([10, 10, 7, 7]).reduce((text, line) => appendLine(text, line), ''),
        );
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        expect(main(['--history', history])).toBe(0);
        expect(log).toHaveBeenLastCalledWith('opened https://x/issues/1');
    });

    it('names gh when it is not on the PATH', () => {
        process.env.PATH = '/nonexistent';
        expect(() => runGh(['issue', 'list'])).toThrow(/gh issue list failed: .*ENOENT/);
    });

    it('reads an open issue that has no body or comments', () => {
        writeFileSync(
            history,
            run([10, 10, 7, 7]).reduce((text, line) => appendLine(text, line), ''),
        );
        const [flag] = segmentTrends(run([10, 10, 7, 7])).flags;
        /** @type {string[][]} */
        const calls = [];
        const fakeGh = (/** @type {readonly string[]} */ args) => {
            calls.push([...args]);
            return args[1] === 'list' ? JSON.stringify([{ number: 5, title: issueTitle(flag) }]) : '';
        };
        main(['--history', history], { print: () => {}, gh: fakeGh });
        expect(calls[1].slice(0, 3)).toEqual(['issue', 'comment', '5']);
    });

    it('names the gh command that failed', () => {
        writeFileSync(
            history,
            run([10, 10, 7, 7]).reduce((text, line) => appendLine(text, line), ''),
        );
        process.env.GH_FAIL = '1';
        expect(() => main(['--history', history], { print: () => {}, gh: runGh })).toThrow(
            /gh issue list failed: boom/,
        );
    });

    it('stops after printing when nothing is flagged, and reports an already-filed range', () => {
        writeFileSync(
            history,
            run([10, 10]).reduce((text, line) => appendLine(text, line), ''),
        );
        /** @type {string[]} */
        const quiet = [];
        main(['--history', history], { print: (t) => quiet.push(t), gh: runGh });
        expect(quiet.at(-1)).toMatch(/skipped: 2 distinct shas, need 3$/);
        writeFileSync(
            history,
            run([10, 10, 10]).reduce((text, line) => appendLine(text, line), ''),
        );
        expect(
            main(['--history', history], {
                print: () => {},
                gh: () => {
                    throw new Error('no gh');
                },
            }),
        ).toBe(0);
        const lines = run([10, 10, 7, 7]);
        writeFileSync(
            history,
            lines.reduce((text, line) => appendLine(text, line), ''),
        );
        const [flag] = segmentTrends(lines).flags;
        const open = JSON.stringify([{ number: 3, title: issueTitle(flag), body: rangeMarker(flag), comments: [] }]);
        /** @type {string[]} */
        const printed = [];
        main(['--history', history], { print: (t) => printed.push(t), gh: () => open });
        expect(printed.at(-1)).toMatch(/^issue #3 already has this range/);
    });
});
