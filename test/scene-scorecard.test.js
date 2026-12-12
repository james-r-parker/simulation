import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { METRICS } from '../js/evo/metric-registry/index.js';
import { SCENE_BINDINGS, SCENE_GAPS, WORLD_BINDINGS } from '../js/evo/metric-registry/scene-evidence.js';
import { SCENES } from '../js/evo/metric-registry/scenes.js';
import { detectorsByScene, main, newestBaselineByName, reading, renderScorecard } from '../scripts/scene-scorecard.mjs';

const REPORT_PATH = 'evals/power/defaults-floor-on-E210.json';
const base = METRICS['eval.median_lifespan'];
const verified = {
    ...base,
    tests: { arithmetic: 'a.test.js', source: 'b.test.js' },
    liveness: { nullShare: 0, distinct: 5, offModeShare: 0.5, report: 'r.json' },
    power: { fpr16: 0.05, fpr32: 0.05, mde16: 0.3, mde32: 0.12, mde64: 0.08, referenceMean: 100, report: 'r.json' },
    minSeeds: /** @type {const} */ (32),
};
const unverified = { ...base, liveness: null, power: null, minSeeds: null };

/** A made-up registry and a report over four seeds: a live detector, a null one, a zero one and an unverified one. */
const FAKE = {
    'fake.live': { ...verified, scenes: ['A real chase', 'G3'] },
    'fake.mostly_null': { ...verified, scenes: ['Pack, or loner'] },
    'fake.zero': { ...verified, scenes: ['Scavenge'] },
    'fake.loose': { ...unverified, scenes: ['Refuge'] },
    'fake.untagged': verified,
};
const REPORT = {
    config: {},
    seeds: [1, 2, 3, 4],
    ticks: 100,
    metrics: {
        'fake.live': { values: [1, 2, 3, null] },
        'fake.mostly_null': { values: [5, null, null, null] },
        'fake.zero': { values: [0, 0, 0, 0] },
        'fake.loose': { values: [9, 9, 9, 9] },
    },
};

/** @type {string[]} */
const dirs = [];
afterEach(() => {
    vi.restoreAllMocks();
    while (dirs.length > 0) {
        rmSync(/** @type {string} */ (dirs.pop()), { recursive: true, force: true });
    }
});

/** @returns {string} a temporary doc path */
function tempDoc() {
    const dir = mkdtempSync(join(tmpdir(), 'scorecard-'));
    dirs.push(dir);
    return join(dir, 'scene-scorecard.md');
}

describe('reading', () => {
    it('takes the mean of the non-null values and the null share', () => {
        expect(reading([1, 2, 3, null])).toEqual({ mean: 2, nullShare: 0.25, seen: true });
    });

    it('does not see a detector that is null on half the seeds or reads 0', () => {
        expect(reading([5, null, null, null]).seen).toBe(false);
        expect(reading([5, 5, null, null]).seen).toBe(false);
        expect(reading([0, 0, 0, 0]).seen).toBe(false);
        expect(reading([])).toEqual({ mean: null, nullShare: 1, seen: false });
    });

    it('reads a pooled metric as its ratio of sums, not the mean of its per-seed ratios', () => {
        // Seed 1: 1 of 1; seed 2: 1 of 9. Per-seed mean (1 + 1/9) / 2 = 0.556; pooled 2 / 10 = 0.2.
        const pooled = [
            { num: 1, den: 1 },
            { num: 1, den: 9 },
        ];
        expect(reading([1, 1 / 9], pooled)).toEqual({ mean: 0.2, nullShare: 0, seen: true });
    });

    it('lets a zero-exposure seed count as null and add nothing to the pooled mean', () => {
        const pooled = [
            { num: 3, den: 4 },
            { num: 0, den: 0 },
        ];
        expect(reading([0.75, null], pooled)).toEqual({ mean: 0.75, nullShare: 0.5, seen: false });
    });
});

describe('detectorsByScene', () => {
    it('lists each tagged metric under each of its scenes and every scene at least as an empty list', () => {
        const byScene = detectorsByScene(FAKE, REPORT);
        expect([...byScene.keys()]).toEqual([...SCENES]);
        expect(byScene.get('A real chase')?.map((d) => d.name)).toEqual(['fake.live']);
        expect(byScene.get('G3')?.[0].cells).toEqual(['2', '0.25', '8%']);
        expect(byScene.get('Abort')).toEqual([]);
    });

    it('throws on a scene outside the closed set', () => {
        const bad = { 'fake.live': { ...verified, scenes: ['Not a scene'] } };
        expect(() => detectorsByScene(bad, REPORT)).toThrow('unknown scene Not a scene on fake.live');
    });
});

describe('renderScorecard', () => {
    const doc = renderScorecard(FAKE, REPORT, REPORT_PATH);
    const stateOf = (/** @type {string} */ scene) =>
        doc
            .split('\n')
            .find(
                (line) =>
                    line.startsWith(`| ${scene} `) && /nonzero|all zero|sparse|no readable|no verified/.test(line),
            );

    it('heads the file with the baseline, its experiment id and the rules hash', () => {
        expect(doc).toMatch(/`evals\/power\/defaults-floor-on-E210\.json` \(experiment E210, rulesHash `[0-9a-f]{16}`/);
    });

    it('shows each scene its detector activity, or that none is verified', () => {
        expect(stateOf('A real chase')).toContain('nonzero');
        expect(stateOf('Pack, or loner')).toContain('sparse');
        expect(stateOf('Scavenge')).toContain('all zero');
        expect(stateOf('Refuge')).toContain('no verified detector');
        expect(stateOf('Abort')).toContain('no verified detector');
    });

    it('names the scene headline in a Headline column, or `no headline`', () => {
        const flagged = {
            ...FAKE,
            'fake.live': {
                ...FAKE['fake.live'],
                headline: /** @type {const} */ ('scene'),
                headlineScenes: ['A real chase'],
            },
        };
        const lines = renderScorecard(flagged, REPORT, REPORT_PATH).split('\n');
        expect(lines.find((l) => l.startsWith('| Scene ') && l.includes('Headline'))).toBeDefined();
        expect(lines.find((l) => l.startsWith('| A real chase ') && l.includes('nonzero'))).toContain('`fake.live`');
        expect(lines.find((l) => l.startsWith('| Abort ') && l.includes('no verified'))).toContain('no headline');
    });

    it('prints the flagged failures and goals as a second table', () => {
        expect(doc).toContain('## What the user flagged');
        expect(doc).toMatch(/\| G3 +\| Hunting in packs +\| nonzero +\|/);
    });
});

describe('renderScorecard, observed column', () => {
    const headline = { headline: /** @type {const} */ ('scene'), headlineScenes: ['Refuge', 'Abort'] };
    const rowOf = (/** @type {boolean} */ signed, /** @type {(number | null)[]} */ values) => {
        const metrics = { 'fake.x': { ...verified, ...headline, signed, scenes: ['Refuge'] } };
        const doc = renderScorecard(metrics, { ...REPORT, metrics: { 'fake.x': { values } } }, REPORT_PATH);
        return doc.split('\n').find((line) => line.startsWith('| Refuge '));
    };

    it('names the sign of a signed contrast and lists all three seed counts', () => {
        expect(rowOf(true, [-3, -3, 0, 1])).toContain('negative (2 negative, 1 zero, 1 positive)');
        expect(rowOf(true, [-2, 2, -2, 2])).toContain('| nonzero ');
        expect(rowOf(true, [-2, 2, -2, 2])).toContain('zero (2 negative, 0 zero, 2 positive)');
    });

    it('prints an unsigned measure as its value, with no preference, and `-` with none', () => {
        expect(rowOf(false, [1, 2, 3, 4])).toMatch(/\| 2\.5 +\|/);
        expect(rowOf(false, [null, null, null, null])).toMatch(/no readable values +\| - /);
    });
});

describe('renderScorecard, evidence', () => {
    const headline = { headline: /** @type {const} */ ('scene'), headlineScenes: ['Refuge'] };
    const metrics = { 'eval.refuge_prey_use_under_threat': { ...verified, ...headline, scenes: ['Refuge'] } };
    const lines = renderScorecard(metrics, { ...REPORT, metrics: {} }, REPORT_PATH).split('\n');

    it('shows the headline evidence type beside its activity', () => {
        expect(lines.find((l) => l.startsWith('| Refuge '))).toContain('| contrast ');
    });

    it('prints an absent companion as unavailable with its owning plan', () => {
        const chase = lines.filter((l) => l.startsWith('| A real chase '));
        expect(chase.some((l) => l.includes('unavailable (fair-chase.md)'))).toBe(true);
        expect(chase.some((l) => l.includes('unavailable (not in this report)'))).toBe(true);
    });
});

describe('renderScorecard, exposure and sensitivity', () => {
    const shares = { ...verified, unit: 'share', scenes: ['Refuge'] };
    const rowOf = (/** @type {Record<string, any>} */ fields, /** @type {Record<string, any>} */ metric) => {
        const entry = /** @type {typeof shares} */ (fields);
        const doc = renderScorecard({ 'fake.x': entry }, { ...REPORT, metrics: { 'fake.x': metric } }, REPORT_PATH);
        const after = doc.slice(doc.indexOf('## Exposure and sensitivity'));
        return /** @type {string} */ (after.split('\n').find((line) => line.startsWith('| `fake.x`')));
    };

    it('pools an imbalanced denominator and keeps the sums and the contributing seeds', () => {
        const pooled = [
            { num: 99, den: 100 },
            { num: 0, den: 1 },
        ];
        const row = rowOf(shares, { values: [0.99, 0], reasons: [null, null], pooled });
        expect(row).toContain('99 / 101 over 2 seeds');
        expect(row).toContain('0.9802');
        expect(row).not.toContain('0.495');
    });

    it('labels why seeds are null, and says so when no reason was recorded', () => {
        const metric = { values: [1, null, null, null], reasons: [null, 'no alarm call', 'no alarm call', null] };
        const row = rowOf(shares, metric);
        expect(row).toContain('1/4');
        expect(row).toContain('no alarm call x2; reason not recorded x1');
    });

    it('prints a share difference and its detectable change in percentage points against the bar', () => {
        const power = { ...verified.power, mde64: 1, fpr64: 0.069, referenceMean: -0.002 };
        const entry = { ...shares, unit: 'share difference', signed: true, power, minSeeds: /** @type {const} */ (64) };
        const row = rowOf(entry, { values: [-0.002, -0.002], reasons: [null, null] });
        expect(row).toContain('-0.2 pp');
        expect(row).toContain('100% (0.2 pp)');
        expect(row).toContain('0.002 of 0.1 (absolute)');
        expect(row).toContain('| 64 ');
        expect(row).toContain('0.069');
    });

    it('prints the detectable change of a share as percentage points', () => {
        const power = { ...verified.power, mde64: 0.05 };
        const row = rowOf({ ...shares, power }, { values: [0.5, 0.5], reasons: [null, null] });
        expect(row).toContain('5 pp');
        expect(row).toContain('0.05 of 0.05 (absolute)');
    });
});

describe('main', () => {
    it('writes the doc and then checks it, and fails a stale one with the fixing command', () => {
        const path = tempDoc();
        const options = { path, metrics: FAKE, reportPath: REPORT_PATH };
        vi.spyOn(process.stdout, 'write').mockReturnValue(true);
        const err = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
        expect(main(['--check'], options)).toBe(1);
        expect(err).toHaveBeenCalledWith(expect.stringContaining('node scripts/scene-scorecard.mjs --write'));
        expect(main(['--write'], options)).toBe(0);
        expect(readFileSync(path, 'utf8')).toContain('# Scene scorecard');
        expect(main(['--check'], options)).toBe(0);
        writeFileSync(path, 'edited\n');
        expect(main(['--check'], options)).toBe(1);
    });

    it('rejects an unknown flag and a missing report', () => {
        const err = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
        expect(main(['--nope'], { metrics: FAKE, reportPath: REPORT_PATH })).toBe(2);
        expect(main(['--check'], { metrics: FAKE, reportPath: null })).toBe(1);
        expect(err).toHaveBeenCalledWith('no shared baseline report under evals/power/\n');
    });

    it('exits nonzero and names a malformed binding on stderr', () => {
        const err = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
        const [first, ...rest] = SCENE_BINDINGS;
        const bindings = { scenes: [{ ...first, unit: 'ticks' }, ...rest], gaps: SCENE_GAPS, world: WORLD_BINDINGS };
        expect(main(['--check'], { metrics: FAKE, reportPath: REPORT_PATH, bindings })).toBe(1);
        expect(err).toHaveBeenCalledWith(
            expect.stringContaining('evidence.invalid {"report":"evals/power/defaults-floor-on-E210.json"'),
        );
    });

    it('keeps the committed doc in step with the real registry and the newest baseline', () => {
        vi.spyOn(process.stdout, 'write').mockReturnValue(true);
        expect(newestBaselineByName()).toMatch(/defaults-floor-on-E\d+\.json$/);
        expect(main(['--check'])).toBe(0);
    });
});
