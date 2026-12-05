import { describe, expect, it } from 'vitest';
import { CHASE_OUTCOME } from '../js/evo/chase-outcome.js';
import { createOpeningRings, FLAG, recordOpeningTick } from '../scripts/lib/chase-opening.mjs';
import {
    addChase,
    addExposure,
    addGroup,
    BIN_COUNT,
    binOf,
    catchReading,
    createExposure,
    createGroup,
    foldChases,
    foldExposure,
    formatExposure,
    formatGroup,
    verdictCatch,
    verdictExposure,
} from '../scripts/lib/chase-losers.mjs';

const { CAUGHT, ESCAPED, GAVE_UP } = CHASE_OUTCOME;

/** @param {number[]} chases per bin @param {number[]} caught per bin @returns {ReturnType<typeof createGroup>} a group */
function group(chases, caught) {
    const g = createGroup();
    g.chases.set(chases);
    g.caught.set(caught);
    return g;
}

describe('binOf', () => {
    it('puts the edges in the upper bin', () => {
        expect([0, 499, 500, 999, 1000, 1999, 2000, 2999].map(binOf)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
        expect(BIN_COUNT).toBe(4);
    });
});

describe('groups', () => {
    it('adds chases by age and end class, folds a life and adds groups', () => {
        const g = createGroup();
        addChase(g, { age: 10, outcome: CAUGHT, ticks: 20 });
        foldChases(g, [
            { age: 600, outcome: ESCAPED, ticks: 30 },
            { age: 2500, outcome: GAVE_UP, ticks: 40 },
        ]);
        expect(Array.from(g.chases)).toEqual([1, 1, 0, 1]);
        expect([g.caught[0], g.escaped[1], g.gaveUp[3], g.ticks[3]]).toEqual([1, 1, 1, 40]);
        const total = createGroup();
        addGroup(total, g);
        addGroup(total, g);
        expect(Array.from(total.chases)).toEqual([2, 2, 0, 2]);
    });
    it('folds the last ticks of a ring into an exposure', () => {
        const rings = createOpeningRings(2, 4);
        for (const flag of [FLAG.NONE, FLAG.CHANCE, FLAG.OPENED]) {
            recordOpeningTick(rings, 1, 0, flag);
        }
        const e = createExposure();
        foldExposure(rings, 1, e);
        addExposure(e, { hunterTicks: 1, sightTicks: 1 });
        expect(e).toEqual({ hunterTicks: 4, sightTicks: 3 });
    });
});

describe('verdictCatch', () => {
    const lived = group([10, 10, 0, 0], [5, 5, 0, 0]);
    it('holds under two thirds of the expected catches and refuses at or above', () => {
        const low = group([10, 10, 0, 0], [3, 3, 0, 0]);
        expect(catchReading(low, lived)).toEqual({ caught: 6, expected: 10, ratio: 0.6 });
        expect(verdictCatch(low, lived).verdict).toBe('holds');
        expect(verdictCatch(group([10, 10, 0, 0], [4, 4, 0, 0]), lived).verdict).toBe('refused');
    });
    it('leaves a bin the lived group has no chases in out of both sides', () => {
        const starved = group([10, 10, 0, 5], [3, 3, 0, 5]);
        expect(catchReading(starved, lived)).toEqual({ caught: 6, expected: 10, ratio: 0.6 });
    });
    it('has no data without a usable bin or an expected catch', () => {
        expect(verdictCatch(createGroup(), lived).verdict).toBe('no data');
        expect(verdictCatch(group([0, 0, 5, 0], [0, 0, 1, 0]), lived).verdict).toBe('no data');
        expect(verdictCatch(lived, createGroup()).line).toMatch(/^A3-catch: no data/);
        expect(catchReading(lived, group([4, 4, 0, 0], [0, 0, 0, 0]))).toBeNull();
    });
    it('pooled needs three quarters of the seeds, rounded up', () => {
        const low = group([10, 10, 0, 0], [3, 3, 0, 0]);
        expect(verdictCatch(low, lived, { holding: 3, seeds: 4 }).verdict).toBe('holds');
        expect(verdictCatch(low, lived, { holding: 2, seeds: 4 }).verdict).toBe('refused');
        expect(verdictCatch(low, lived, { holding: 1, seeds: 2 }).verdict).toBe('refused');
        expect(verdictCatch(low, lived, { holding: 2, seeds: 3 }).line).toMatch(/at least three quarters.*so 3/);
        const high = group([10, 10, 0, 0], [5, 5, 0, 0]);
        expect(verdictCatch(high, lived, { holding: 4, seeds: 4 }).verdict).toBe('refused');
    });
});

describe('verdictExposure', () => {
    it('holds under half the world share, refuses at it, has no data without ticks', () => {
        const world = { hunterTicks: 100, sightTicks: 40 };
        expect(verdictExposure({ hunterTicks: 100, sightTicks: 19 }, world).verdict).toBe('holds');
        expect(verdictExposure({ hunterTicks: 100, sightTicks: 20 }, world).verdict).toBe('refused');
        expect(verdictExposure(createExposure(), world).verdict).toBe('no data');
        expect(verdictExposure(world, createExposure()).line).toMatch(/^A3-exposure: no data/);
    });
});

describe('formatting', () => {
    it('prints a row per bin and the exposure share', () => {
        const g = createGroup();
        addChase(g, { age: 10, outcome: CAUGHT, ticks: 20 });
        const lines = formatGroup('lived', g);
        expect(lines).toHaveLength(1 + BIN_COUNT);
        expect(lines[1]).toContain('1.00 / 0.00 / 0.00  20.00');
        expect(lines[2]).toContain('-');
        expect(formatExposure('world', { hunterTicks: 4, sightTicks: 1 })).toBe(
            'world: idle sightings 0.25 of 4 hunter ticks',
        );
    });
});
