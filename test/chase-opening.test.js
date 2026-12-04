import { describe, expect, it } from 'vitest';
import {
    addChance,
    addTable,
    BARS,
    BINS,
    cellOf,
    energyBinOf,
    createOpeningRings,
    createTable,
    FLAG,
    foldRing,
    formatTable,
    quarterOf,
    rateOf,
    recordOpeningTick,
    resetOpeningSlot,
    sumCells,
    verdictBrain,
    verdictLines,
    verdictEnergy,
    verdictStore,
} from '../scripts/lib/chase-opening.mjs';
import { WINDOW } from '../scripts/lib/starved-hunters.mjs';

/**
 * @param {Record<number, [number, number]>} cells cell -> [chances, openings]
 * @returns {ReturnType<typeof createTable>} a table
 */
function table(cells) {
    const t = createTable();
    for (const [cell, [chances, openings]] of Object.entries(cells)) {
        t.chances[Number(cell)] = chances;
        t.openings[Number(cell)] = openings;
    }
    return t;
}

const cell = (/** @type {number} */ e, /** @type {number} */ s) => e * BINS + s;

describe('binning', () => {
    it('puts the quarter edges in the upper bin and clamps above 1', () => {
        expect([0, 0.2499, 0.25, 0.4999, 0.5, 0.7499, 0.75, 0.999, 1, 1.4].map(quarterOf)).toEqual([
            0, 0, 1, 1, 2, 2, 3, 3, 3, 3,
        ]);
        expect(quarterOf(-0.1)).toBe(0);
        expect(quarterOf(NaN)).toBe(3);
        expect(cellOf(0.3, 1)).toBe(cell(1, 3));
    });

    it('bins energy by the start stock: under a quarter, under a half, under all of it, above it', () => {
        expect([0, 0.2499, 0.25, 0.4999, 0.5, 0.999, 1, 12, NaN].map(energyBinOf)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 3]);
        expect(cellOf(0.6, 0.1)).toBe(cell(2, 0));
    });
});

describe('rates and sums', () => {
    it('is openings per 100 chances, NaN for none', () => {
        const t = table({ 0: [200, 5] });
        expect(rateOf(sumCells(t, () => true))).toBe(2.5);
        expect(rateOf(sumCells(t, (c) => c === 1))).toBeNaN();
        addChance(t, 0, true);
        expect(t.chances[0]).toBe(201);
        expect(t.openings[0]).toBe(6);
    });
    it('prints both grids and the marginals', () => {
        const lines = formatTable('world', table({ [cell(0, 0)]: [10, 1] }));
        expect(lines[0]).toMatch(/^world:/);
        expect(lines).toHaveLength(1 + BINS + BINS);
        expect(lines[1]).toContain('10');
        expect(lines[1]).toContain('10.00');
    });
});

describe('A2-energy and A2-store', () => {
    it('holds when the low rate is under half the high rate', () => {
        const t = table({ [cell(0, 0)]: [100, 1], [cell(2, 1)]: [100, 4], [cell(3, 3)]: [100, 0.5] });
        expect(verdictEnergy(t).verdict).toBe('holds');
        expect(verdictStore(t).verdict).toBe('refused');
    });
    it('is refused at exactly half and when the rate rises with hunger', () => {
        expect(verdictEnergy(table({ [cell(0, 0)]: [100, 2], [cell(2, 0)]: [100, 4] })).verdict).toBe('refused');
        expect(verdictEnergy(table({ [cell(0, 0)]: [100, 9], [cell(3, 0)]: [100, 4] })).verdict).toBe('refused');
        expect(BARS.ratio).toBe(0.5);
    });
    it('reads the store by its lowest and its top quarter', () => {
        const t = table({ [cell(1, 0)]: [100, 1], [cell(1, 1)]: [100, 9], [cell(2, 3)]: [100, 5] });
        expect(verdictStore(t).verdict).toBe('holds');
    });
    it('gives no data when a side has no chance ticks', () => {
        expect(verdictEnergy(table({ [cell(0, 0)]: [100, 1] })).verdict).toBe('no data');
        expect(verdictStore(table({ [cell(0, 3)]: [100, 1] })).verdict).toBe('no data');
        expect(verdictEnergy(createTable()).line).toContain('no data');
    });
});

describe('A2-brain', () => {
    const world = table({ [cell(0, 0)]: [1000, 100], [cell(3, 3)]: [1000, 20] });
    it('holds when the starved open under half what the world expects in their own bins', () => {
        const starved = table({ [cell(0, 0)]: [100, 4], [cell(3, 3)]: [100, 0] });
        expect(verdictBrain(world, starved).verdict).toBe('holds');
    });
    it('weights by the starved ticks per bin: a bin mix alone does not make it hold', () => {
        const starved = table({ [cell(0, 0)]: [100, 9] });
        expect(verdictBrain(world, starved).verdict).toBe('refused');
    });
    it('is refused at the bar', () => {
        expect(verdictBrain(world, table({ [cell(0, 0)]: [100, 5] })).verdict).toBe('refused');
    });
    it('gives no data for no starved chances, and leaves out bins the world never saw', () => {
        expect(verdictBrain(world, createTable()).verdict).toBe('no data');
        expect(verdictBrain(world, table({ [cell(1, 1)]: [50, 0] })).verdict).toBe('no data');
        expect(verdictBrain(createTable(), table({ [cell(1, 1)]: [50, 0] })).verdict).toBe('no data');
    });
});

describe('the starved ring fold', () => {
    it('folds only the last WINDOW ticks of a longer life', () => {
        const rings = createOpeningRings(2);
        for (let t = 0; t < WINDOW + 100; t++) {
            recordOpeningTick(rings, 1, t < 100 ? 5 : 6, t < 100 ? FLAG.OPENED : FLAG.CHANCE);
        }
        const t = createTable();
        foldRing(rings, 1, t);
        expect(t.chances[5]).toBe(0);
        expect(t.chances[6]).toBe(WINDOW);
        expect(t.openings[6]).toBe(0);
    });
    it('skips ticks with no chance, counts an opening as a chance, and resets on a birth', () => {
        const rings = createOpeningRings(2);
        recordOpeningTick(rings, 0, 3, FLAG.NONE);
        recordOpeningTick(rings, 0, 3, FLAG.OPENED);
        recordOpeningTick(rings, 0, 3, FLAG.CHANCE);
        const t = createTable();
        foldRing(rings, 0, t);
        expect([t.chances[3], t.openings[3]]).toEqual([2, 1]);
        resetOpeningSlot(rings, 0);
        recordOpeningTick(rings, 0, 4, FLAG.CHANCE);
        const after = createTable();
        foldRing(rings, 0, after);
        expect(after.chances[3]).toBe(0);
        expect(after.chances[4]).toBe(1);
    });
});

describe('addTable and the verdict lines', () => {
    it('adds tables cell by cell and prints the three lines', () => {
        const a = table({ 0: [10, 1] });
        addTable(a, table({ 0: [5, 2], 3: [1, 0] }));
        expect([a.chances[0], a.openings[0], a.chances[3]]).toEqual([15, 3, 1]);
        const lines = verdictLines(a, createTable());
        expect(lines.map((l) => l.split(/[ :]/)[0])).toEqual(['A2-energy', 'A2-store', 'A2-brain']);
    });
});
