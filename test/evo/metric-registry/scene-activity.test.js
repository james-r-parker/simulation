import { describe, expect, it } from 'vitest';
import {
    detectorActivity,
    observedSign,
    sceneActivity,
    seedCounts,
} from '../../../js/evo/metric-registry/scene-activity.js';

/** @returns {(number | null)[]} `n` copies of a value */
const fill = (/** @type {number} */ n, /** @type {number | null} */ v) => new Array(n).fill(v);

describe('seedCounts', () => {
    it('counts a negative refuge contrast without calling it absent', () => {
        const refuge = [...fill(115, -0.003), ...fill(12, 0.001), 0];
        expect(seedCounts(refuge)).toEqual({ attempted: 128, read: 128, negative: 115, zero: 1, positive: 12 });
        expect(detectorActivity(refuge)).toBe('nonzero');
    });

    it('keeps cancelling signs as four nonzero observations although their mean is 0', () => {
        const values = [-2, 2, -2, 2];
        expect(seedCounts(values)).toMatchObject({ negative: 2, zero: 0, positive: 2 });
        expect(detectorActivity(values)).toBe('nonzero');
    });
});

describe('detectorActivity', () => {
    it('reads a perfect departure as all zero, not as missing', () => {
        expect(detectorActivity([0, 0, 0, 0])).toBe('all zero');
    });

    it('tells no readable values from sparse ones', () => {
        expect(detectorActivity([])).toBe('no readable values');
        expect(detectorActivity(fill(128, null))).toBe('no readable values');
        expect(detectorActivity([...fill(126, null), 1, -1])).toBe('sparse');
        expect(detectorActivity([3, 3, null, null])).toBe('sparse');
        expect(detectorActivity([3, 3, 3, null])).toBe('nonzero');
    });
});

describe('observedSign', () => {
    it('names the sign of an estimate, or `-` for none', () => {
        expect([observedSign(-0.1), observedSign(0), observedSign(2), observedSign(null)]).toEqual([
            'negative',
            'zero',
            'positive',
            '-',
        ]);
    });
});

describe('sceneActivity', () => {
    const detector = (/** @type {string} */ status, /** @type {string} */ activity) => ({ status, activity });

    it('is `no verified detector` for no detector or only unverified ones', () => {
        expect(sceneActivity([])).toBe('no verified detector');
        expect(sceneActivity([detector('unverified', 'nonzero')])).toBe('no verified detector');
    });

    it('takes the most informative activity of the verified detectors only', () => {
        const all = ['no readable values', 'sparse', 'all zero', 'nonzero'];
        for (let i = 0; i < all.length; i++) {
            const list = all.slice(0, i + 1).map((activity) => detector('verified', activity));
            expect(sceneActivity([...list, detector('unverified', 'nonzero')])).toBe(all[i]);
        }
    });
});
