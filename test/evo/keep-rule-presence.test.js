import { describe, expect, it } from 'vitest';
import { PRESENCE_MARGIN, presenceGuard, presenceShares } from '../../js/evo/keep-rule-presence.js';
import { formatKeepRule, keepRule } from '../../js/evo/keep-rule.js';

const N = 32;
const SEEDS = Array.from({ length: N }, (_, i) => i + 1);
const SAMPLES = 20;

/**
 * @param {number} present samples from tick 10000 on (the last 11 of 20 at interval 1000) with a hunter
 * @returns {number[]} a hunters series: hunters on every sample before burn-in, then `present` of the 11 after
 */
function hunters(present) {
    return Array.from({ length: SAMPLES }, (_, j) => (j < 9 || j - 9 < present ? 3 : 0));
}

/**
 * @param {readonly number[]} present per seed, the samples after burn-in with a hunter (0 to 11)
 * @returns {Record<string, any>} a report with hunter traces and the metrics the other guards read
 */
function report(present) {
    const metric = (/** @type {number[]} */ values) => ({ values, reasons: values.map(() => null), mean: 0, sd: 0 });
    return {
        seeds: SEEDS,
        metrics: {
            'eval.predators_at_end': metric(SEEDS.map(() => 5)),
            'eval.hunter_catches_per_1k_settled': metric(SEEDS.map(() => 1)),
        },
        traces: present.map((p) => ({
            interval: 1000,
            spec: [100, 50],
            pop: SEEDS.map(() => 300),
            hunters: hunters(p),
        })),
    };
}

const all = (/** @type {number} */ p) => SEEDS.map(() => p);

describe('presenceShares', () => {
    it('reads the share of samples from burn-in on with a hunter, ignoring the samples before it', () => {
        const shares = presenceShares(report([11, 0, 5, ...all(11).slice(3)]));
        expect(shares?.slice(0, 3)).toEqual([1, 0, 5 / 11]);
    });

    it('is null without traces, without a hunters series, or with no sample after burn-in', () => {
        expect(presenceShares({ seeds: SEEDS, metrics: {} })).toBeNull();
        const bare = report(all(11));
        delete bare.traces[0].hunters;
        expect(presenceShares(bare)).toBeNull();
        const short = report(all(11));
        short.traces[0].hunters = [3, 3];
        expect(presenceShares(short)).toBeNull();
    });
});

describe('presenceGuard', () => {
    it('reads worse when most seeds lose hunter presence, and counts only moves beyond the margin', () => {
        const guard = presenceGuard(report(all(11)), report([...all(3).slice(0, 20), ...all(11).slice(20)]));
        expect(guard).toMatchObject({ name: 'present', verdict: 'worse', harmed: 20, recovered: 0 });
        expect(guard.diff).toBeCloseTo((20 * (3 / 11 - 1)) / N);
        // one sample of 11 is 0.09, above the margin; a move under it is no move
        expect(1 / 11).toBeGreaterThan(PRESENCE_MARGIN);
        const flat = presenceGuard(report(all(11)), report(all(11)));
        expect(flat).toMatchObject({ verdict: 'no-harm', harmed: 0, recovered: 0, p: 1 });
    });

    it('reads better when most seeds gain it, and no harm on an even split', () => {
        expect(presenceGuard(report(all(2)), report(all(9))).verdict).toBe('better');
        const split = [...all(0).slice(0, 8), ...all(11).slice(8, 16), ...all(5).slice(16)];
        const swapped = [...all(11).slice(0, 8), ...all(0).slice(8, 16), ...all(5).slice(16)];
        expect(presenceGuard(report(split), report(swapped))).toMatchObject({
            verdict: 'no-harm',
            harmed: 8,
            recovered: 8,
        });
    });

    it('is unchecked when a report lacks the hunter traces', () => {
        expect(presenceGuard({ seeds: SEEDS, metrics: {} }, report(all(11)))).toMatchObject({
            verdict: 'unchecked',
            note: 'the report lacks the hunter traces',
        });
    });
});

describe('the keep rule with the presence guard', () => {
    it('reads WORSE when hunters vanish mid-run though they are alive at the last tick', () => {
        const options = { status: () => 'verified', seedsFor: () => 16 };
        const result = keepRule(report(all(11)), report(all(2)), options);
        expect(result.guards.find((g) => g.name === 'alive')?.verdict).toBe('no-harm');
        expect(result.worse).toBe(true);
        const lines = formatKeepRule(result).join('\n');
        expect(lines).toContain('guard present: worse, 32 seeds harmed vs 0 recovered');
        expect(lines).toContain('keep rule: WORSE');
    });

    it('reads no harm detected when every guard ran, the presence guard among them, and none is worse', () => {
        const options = { status: () => 'verified', seedsFor: () => 16 };
        const lines = formatKeepRule(keepRule(report(all(11)), report(all(11)), options)).join('\n');
        expect(lines).toContain('guard present: no-harm, 0 seeds harmed vs 0 recovered');
        expect(lines).toContain('keep rule: no harm detected at this size');
    });
});
