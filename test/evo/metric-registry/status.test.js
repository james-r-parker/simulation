// metricStatus and the liveness and power bars of the metric registry (docs/designs/metric-trust.md).

import { describe, expect, it } from 'vitest';
import { entry } from '../../../js/evo/metric-registry/entry.js';
import {
    meetsLivenessBar,
    isFlat,
    meetsPowerBar,
    metricStatus,
    minSeedsFromPower,
} from '../../../js/evo/metric-registry/status.js';

const BASE = {
    module: 'js/evo/metrics.js',
    meaning: 'm',
    counts: 'c',
    unit: 'ticks',
    direction: /** @type {const} */ ('higher'),
    nullWhen: [],
};

/** @param {number} fpr @param {number} mde @param {number} [referenceMean] @returns {import('../../../js/evo/metric-registry/entry.js').Power} a power read, same at both seed counts */
const power = (fpr, mde, referenceMean = 100) => ({
    fpr16: fpr,
    fpr32: fpr,
    fpr64: fpr,
    mde16: mde,
    mde32: mde,
    mde64: mde,
    referenceMean,
    report: 'r.json',
});

const LIVE = { nullShare: 0.1, distinct: 2, offModeShare: 0.05, report: 'r.json' };

/** @returns {import('../../../js/evo/metric-registry/entry.js').MetricEntry} an entry with every check filled */
function full() {
    return {
        ...entry('core', BASE),
        tests: { arithmetic: 'a.test.js', source: 's.test.js' },
        liveness: LIVE,
        power: power(0.05, 0.1),
        minSeeds: 16,
    };
}

describe('metricStatus', () => {
    it('is unverified for a fresh entry', () => {
        expect(metricStatus(entry('core', BASE))).toBe('unverified');
    });

    it('is verified when every check is filled', () => {
        expect(metricStatus(full())).toBe('verified');
    });

    it('is deprecated when deprecated is set, whatever else is filled', () => {
        expect(metricStatus({ ...full(), deprecated: 'no plantable answer' })).toBe('deprecated');
    });

    it.each([
        ['arithmetic test', { tests: { arithmetic: '', source: 's.test.js' } }],
        ['source test', { tests: { arithmetic: 'a.test.js', source: '' } }],
        ['liveness', { liveness: null }],
        ['power', { power: null }],
        ['minSeeds', { minSeeds: null }],
    ])('is unverified without the %s', (_name, patch) => {
        expect(metricStatus({ ...full(), ...patch })).toBe('unverified');
    });

    it('is unverified when unverifiedWhy says the power bar cannot be read, however good the read looks (metric-noise T30)', () => {
        expect(metricStatus({ ...full(), unverifiedWhy: 'scale below every bar' })).toBe('unverified');
    });

    it('accepts a liveness that misses the bar when expectedFlat says why', () => {
        const flat = { ...full(), liveness: { nullShare: 1, distinct: 0, offModeShare: 0, report: 'r.json' } };
        expect(metricStatus(flat)).toBe('unverified');
        expect(metricStatus({ ...flat, expectedFlat: 'needs the herd feature' })).toBe('verified');
    });
});

describe('isFlat (metric-noise T29)', () => {
    const MISSES = { nullShare: 0, distinct: 2, offModeShare: 1 / 128, report: 'r.json' };

    it('is true for a liveness read that misses the bar with an expectedFlat reason, and the status stays verified', () => {
        const flat = { ...full(), liveness: MISSES, expectedFlat: 'no calls at the defaults' };
        expect(isFlat(flat)).toBe(true);
        expect(metricStatus(flat)).toBe('verified');
    });

    it('is false when the liveness read meets the bar, even with an expectedFlat reason', () => {
        expect(isFlat({ ...full(), expectedFlat: 'stale reason' })).toBe(false);
    });

    it('is false without an expectedFlat reason or without a liveness read', () => {
        expect(isFlat({ ...full(), liveness: MISSES })).toBe(false);
        expect(isFlat({ ...full(), liveness: null, expectedFlat: 'not read yet' })).toBe(false);
    });
});

describe('meetsLivenessBar', () => {
    it('holds at null on 10% of seeds, 2 distinct values and 5% of seeds off the mode', () => {
        expect(meetsLivenessBar({ nullShare: 0.1, distinct: 2, offModeShare: 0.05, report: 'r' })).toBe(true);
    });

    it('fails above 10% null or below 2 values', () => {
        expect(meetsLivenessBar({ nullShare: 0.11, distinct: 2, offModeShare: 0.5, report: 'r' })).toBe(false);
        expect(meetsLivenessBar({ nullShare: 0, distinct: 1, offModeShare: 0, report: 'r' })).toBe(false);
    });

    it('fails a metric that differs from its most common value on 1 of 128 seeds', () => {
        expect(meetsLivenessBar({ nullShare: 0, distinct: 2, offModeShare: 1 / 128, report: 'r' })).toBe(false);
    });

    it('fails just below 5% off the mode and holds at 5%', () => {
        expect(meetsLivenessBar({ nullShare: 0, distinct: 2, offModeShare: 0.049, report: 'r' })).toBe(false);
        expect(meetsLivenessBar({ nullShare: 0, distinct: 2, offModeShare: 0.05, report: 'r' })).toBe(true);
    });
});

describe('meetsPowerBar', () => {
    /**
     * @param {string} unit the unit
     * @param {import('../../../js/evo/metric-registry/entry.js').Power} p the power read
     * @param {16 | 32 | 64} [seeds] the seed count
     * @returns {boolean} whether the bar holds
     */
    const at = (unit, p, seeds = 16) => meetsPowerBar({ unit, power: p }, seeds);

    it('holds a relative metric at fpr 0.10 and a change of 0.20 of the mean, and fails just past either', () => {
        expect(at('ticks', power(0.1, 0.2))).toBe(true);
        expect(at('ticks', power(0.101, 0.2))).toBe(false);
        expect(at('ticks', power(0.1, 0.21))).toBe(false);
    });

    it('reads a live share whose mean is under the 0.05 share bar against the relative 0.20 (E305: eval.herd_carcass_meal_share_pooled, mean 0.0136, passed at 0.03 absolute)', () => {
        expect(at('share', power(0, 0.03, 0.0136))).toBe(false);
        expect(at('share', power(0.05, 0.002, 0.0136))).toBe(true);
        expect(at('share', power(0.05, 0.003, 0.0136))).toBe(false);
        expect(at('share', power(0.05, 0.05, 0.05))).toBe(true);
    });

    it('keeps the absolute share bar for a flat share or one whose mean is 0, which reads flat (metric-noise T29)', () => {
        expect(at('share', power(0, 0.02, 0))).toBe(true);
        const flat = { unit: 'share', expectedFlat: 'the effect is off at the defaults', power: power(0, 0.02, 7e-8) };
        expect(meetsPowerBar(flat, 16)).toBe(true);
    });

    it('compares the detectable change of a share of mean at least 0.05 with an absolute 0.05', () => {
        expect(at('share', power(0.05, 0.05, 0.1))).toBe(true);
        expect(at('share', power(0.05, 0.05, 0.9))).toBe(true);
        expect(at('share', power(0.05, 0.075, 0.9))).toBe(false);
        expect(at('share', power(0.05, 0.05, 0.1), 32)).toBe(true);
        expect(at('share', power(0.05, 0.1, 0.1))).toBe(false);
    });

    it('uses an absolute 0.10 for a correlation or a trend', () => {
        expect(at('correlation', power(0.05, 0.5, 0.2))).toBe(true);
        expect(at('trend', power(0.05, 0.6, 0.2))).toBe(false);
    });

    it('uses the absolute 0.10 for a signed metric whose reference mean is within 0.01 of 0 (metric-noise T30: the `signed` flag, not the unit)', () => {
        const at0 = (/** @type {number} */ mean, signed = true) =>
            meetsPowerBar({ unit: 'share difference', signed, power: power(0.05, 5, mean) }, 16);
        expect(at0(0.01)).toBe(true);
        expect(at0(-0.01)).toBe(true);
        expect(at0(0.02)).toBe(false);
    });

    it('keeps the relative bar for an unsigned metric whatever its unit is called', () => {
        expect(at('share difference', power(0.05, 5, 0.005))).toBe(false);
        expect(at('slope', power(0.05, 5, 0.005))).toBe(false);
    });

    it('reads a signed metric of a unit shared with unsigned ones against the absolute bar (E276: eval.mother_wait_by_condition, ticks)', () => {
        expect(meetsPowerBar({ unit: 'ticks', signed: true, power: power(0.05, 5, 0.005) }, 16)).toBe(true);
        expect(meetsPowerBar({ unit: 'ticks', power: power(0.05, 5, 0.005) }, 16)).toBe(false);
    });

    it('reads a per-chase slope that sits around 0 against the absolute bar (E276: eval.hunter_conversion_by_dose, mean -0.0018, seeds from -0.08 to 0.02)', () => {
        expect(meetsPowerBar({ unit: 'catch per prior chase', signed: true, power: power(0.05, 5, -0.0018) }, 16)).toBe(
            true,
        );
    });

    it('holds a small but positive magnitude to 0.20 of its mean, not the absolute bar (metric-noise T16)', () => {
        // E276: eval.gene_spread.size (ratio, mean 0.006, change 0.3 of it) and eval.herd_seeded_patches (mean
        // 0.008, change 0.75) passed through the absolute bar although they cannot see a 30% or 75% change.
        expect(at('ratio', power(0.05, 0.3, 0.006))).toBe(false);
        expect(at('patches per 1k ticks', power(0.05, 0.75, 0.008))).toBe(false);
        expect(at('count', power(0.05, 0.2, 0.005))).toBe(true);
    });

    it('fails when the change or the rate was not measured', () => {
        expect(at('ticks', { ...power(0.05, 0.1), mde16: null })).toBe(false);
        expect(at('ticks', { ...power(0.05, 0.1), fpr16: null })).toBe(false);
    });

    it('reads the 32-seed pair for 32 seeds', () => {
        const p = { ...power(0.05, 0.1), fpr32: 0.5 };
        expect(at('ticks', p, 16)).toBe(true);
        expect(at('ticks', p, 32)).toBe(false);
    });
});

describe('the 64-seed reading', () => {
    it('is read for 64 seeds, and absent or null means the bar is not met', () => {
        const p = { ...power(0.05, 0.1), fpr64: 0.5 };
        expect(meetsPowerBar({ unit: 'ticks', power: p }, 32)).toBe(true);
        expect(meetsPowerBar({ unit: 'ticks', power: p }, 64)).toBe(false);
        const old = { ...power(0.05, 0.1), fpr64: undefined, mde64: undefined };
        expect(meetsPowerBar({ unit: 'ticks', power: old }, 64)).toBe(false);
        expect(meetsPowerBar({ unit: 'ticks', power: { ...old, fpr64: null, mde64: 0.1 } }, 64)).toBe(false);
    });
});

describe('minSeedsFromPower', () => {
    it('gives 64 when only 64 seeds meet the bar, and null when none does', () => {
        const only64 = { ...power(0.05, 0.5), mde64: 0.2 };
        expect(minSeedsFromPower({ unit: 'ticks', power: only64 })).toBe(64);
        expect(minSeedsFromPower({ unit: 'ticks', power: { ...only64, mde64: 0.21 } })).toBe(null);
        expect(minSeedsFromPower({ unit: 'share', power: { ...power(0.05, 0.1), mde64: 0.05 } })).toBe(64);
    });

    it('gives 16 when 16 seeds meet the bar, 32 when only 32 do, null otherwise', () => {
        expect(minSeedsFromPower({ unit: 'ticks', power: power(0.05, 0.1) })).toBe(16);
        const late = { ...power(0.05, 0.1), mde16: 0.5 };
        expect(minSeedsFromPower({ unit: 'ticks', power: late })).toBe(32);
        expect(minSeedsFromPower({ unit: 'ticks', power: { ...late, mde32: 0.5, mde64: 0.5 } })).toBe(null);
    });
});
