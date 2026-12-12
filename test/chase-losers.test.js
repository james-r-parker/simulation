import { describe, expect, it } from 'vitest';
import { CHASE_OUTCOME } from '../js/evo/chase-outcome.js';
import { createOpeningRings, FLAG, recordOpeningTick } from '../scripts/lib/chase-opening.mjs';
import { contrastOf, decilesOf, sharesOf } from '../scripts/lib/chase-losers-match.mjs';
import {
    CONTRAST_BARS,
    formatContrast,
    formatRates,
    leaderOf,
    startVerdict,
} from '../scripts/lib/chase-losers-contrast.mjs';
import { budgetLife } from './helpers/budget-lives.js';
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

/** @param {number} id @param {Parameters<typeof budgetLife>[0]} [over] a survivor of 3000 ticks, which breaks even */
const survivor = (id, over = {}) =>
    budgetLife({ id, fate: 'alive', cause: '', ticks: 3000, each: { kill: 1, standing: 1 }, ...over });
/** @param {ReturnType<typeof contrastOf>} c */
const idsOf = (c) => ({
    matched: c.pairs.matched.map((p) => [p.starved, p.alive]),
    anyStart: c.pairs.anyStart.map((p) => [p.starved, p.alive]),
});

describe('the matched contrast', () => {
    it('reuses the least-used survivor, ties by birth tick then genome id, whatever order the lives come in', () => {
        const lives = [
            survivor(13, { born: 9 }),
            survivor(12, { born: 5 }),
            survivor(11, { born: 5 }),
            ...[7, 6, 5, 3, 2].map((id) => budgetLife({ id, born: 20 })),
            budgetLife({ id: 4, born: 1 }),
        ];
        const want = [
            [4, 11],
            [2, 12],
            [3, 13],
            [5, 11],
            [6, 12],
            [7, 13],
        ];
        const c = contrastOf(lives);
        expect(idsOf(c)).toEqual({ matched: want, anyStart: want });
        expect(c.survivors).toEqual({ matched: { distinct: 3, most: 2 }, anyStart: { distinct: 3, most: 2 } });
        expect(contrastOf([...lives].reverse()).pairs).toEqual(c.pairs);
    });

    it('counts uses within a pass, so a survivor taken in the first is not passed over in the second', () => {
        const c = contrastOf([budgetLife({ id: 1 }), survivor(2, { born: 1 }), survivor(3, { born: 2 })]);
        expect(idsOf(c)).toEqual({ matched: [[1, 2]], anyStart: [[1, 2]] });
    });

    it('puts equal birth energies in one decile', () => {
        const lives = [5, 5, 5, 9].map((initial, id) => budgetLife({ id, initial }));
        expect([...decilesOf(lives).values()]).toEqual([0, 0, 0, 7]);
    });

    it('pairs within a birth source only, in both passes, and takes deciles within it', () => {
        const lives = [
            budgetLife({ id: 1, source: 'split' }),
            budgetLife({ id: 2, source: 'mate' }),
            survivor(3, { source: 'split' }),
            survivor(4, { source: 'split' }),
        ];
        const c = contrastOf(lives);
        expect(idsOf(c)).toEqual({ matched: [[1, 3]], anyStart: [[1, 3]] });
        expect(c.unpaired.lives).toBe(1);
        expect(Object.keys(c.exposure)).toEqual(['mate', 'split']);
        expect([c.exposure.mate.starved.lives, c.exposure.mate.alive.lives]).toEqual([1, 0]);
    });

    it('matches on birth energy in one pass and not in the other, over the same starved hunters', () => {
        const lives = [
            budgetLife({ id: 1, initial: 400 }),
            survivor(2, { born: 1, initial: 900 }),
            survivor(3, { born: 2, initial: 400 }),
        ];
        const c = contrastOf(lives);
        expect(idsOf(c)).toEqual({ matched: [[1, 3]], anyStart: [[1, 2]] });
        expect([c.matched?.opening, c.anyStart?.opening]).toEqual([0, 500]);
        expect(c.startGap).toEqual({ lives: 1, gap: 250 });
    });

    it('needs 5 distinct survivors, however many pairs they make', () => {
        const seedOf = (/** @type {number} */ survivors) =>
            contrastOf([
                ...Array.from({ length: 30 }, (_, id) => budgetLife({ id })),
                ...Array.from({ length: survivors }, (_, i) => survivor(100 + i)),
            ]);
        const [four, five] = [seedOf(4), seedOf(5)];
        expect([four.retained, four.survivors.matched, four.readable]).toEqual([1, { distinct: 4, most: 8 }, false]);
        expect([five.retained, five.survivors.matched, five.readable]).toEqual([1, { distinct: 5, most: 6 }, true]);
        expect(formatContrast(four)[2]).toMatch(
            /^pairs 30, 1\.00 .* 4 distinct survivors, .*most 8 times.*: not readable$/,
        );
        expect(formatContrast(five)[2]).toMatch(/ 5 distinct survivors, .*most 6 times.*: readable$/);
    });

    it('needs half the starved hunters and 10 pairs, and counts those with no survivor in their source', () => {
        const seedOf = (/** @type {number} */ paired, /** @type {number} */ alone) =>
            contrastOf([
                ...Array.from({ length: paired }, (_, id) => budgetLife({ id })),
                ...Array.from({ length: alone }, (_, i) => budgetLife({ id: 50 + i, source: 'mate' })),
                ...Array.from({ length: 5 }, (_, i) => survivor(100 + i)),
            ]);
        const [half, under] = [seedOf(10, 10), seedOf(10, 11)];
        expect([half.retained, half.unpaired.lives, half.readable]).toEqual([0.5, 10, true]);
        expect([under.unpaired.lives, under.readable]).toEqual([11, false]);
        expect(seedOf(9, 0).readable).toBe(false);
    });

    it('reads a seed with no survivor, and one with no life, without a number it does not have', () => {
        for (const lives of [[budgetLife({})], []]) {
            const c = contrastOf(lives);
            expect([c.matched, c.anyStart, c.startGap.gap, c.readable]).toEqual([null, null, null, false]);
            expect(c.survivors.matched).toEqual({ distinct: 0, most: 0 });
            expect(formatContrast(c).join('\n')).not.toMatch(/NaN|undefined|Infinity/);
        }
    });

    it('leaves hunters that died another way or were still young out of the pairs, and counts them', () => {
        const c = contrastOf([
            budgetLife({ id: 1, fate: 'other', cause: 'eaten' }),
            budgetLife({ id: 2, fate: 'censored', cause: '' }),
            survivor(3),
        ]);
        expect(c.fates).toEqual({ starved: 0, alive: 1, other: 1, censored: 1 });
        expect(c.pairs.matched).toEqual([]);
    });

    it('keeps a negative part signed, and gives no shares of a gap that is not positive', () => {
        // Over 100 ticks the survivor takes in 100 more and pays 150 more to move: it closes 50 behind.
        const c = contrastOf([budgetLife({ id: 1 }), survivor(2, { each: { kill: 1, standing: 1, move: 1.5 } })]);
        expect([c.matched?.gap, c.matched?.intake, c.matched?.spend.move]).toEqual([-50, 100, -150]);
        expect(sharesOf(c.matched)).toBeNull();
        expect(formatContrast(c)[3]).toMatch(/closing gap -50\.0 \(not positive, so no shares\).*move -150\.0/);
        const ahead = contrastOf([budgetLife({ id: 1 }), survivor(2, { each: { kill: 1, standing: 1, move: 0.5 } })]);
        expect(sharesOf(ahead.matched)).toMatchObject({ intake: 2, move: -1 });
        expect(formatContrast(ahead)[3]).toMatch(
            /closing gap 50\.0 = .*intake 100\.0 \(2\.00\).*move -50\.0 \(-1\.00\)/,
        );
    });
});

describe('formatRates', () => {
    it('prints each group by source and age band, in energy per 100 ticks', () => {
        const lines = formatRates(contrastOf([budgetLife({ id: 1, ticks: 300, each: { miss: 2 } }), survivor(2)]));
        expect(lines[0]).toMatch(/^split \(1 starved, 1 alive\).* kill \/ bite/);
        expect(lines.filter((l) => /^ {2}starved/.test(l))).toHaveLength(2);
        expect(lines.filter((l) => /^ {2}alive/.test(l))).toHaveLength(12);
        expect(lines[2]).toMatch(/^ {2}starved +250-500 +50 .*\/ 200\.0 \//);
    });
});

describe('startVerdict', () => {
    const split = (/** @type {number} */ gap, spend = {}) => ({
        ...contrastOf([budgetLife({ id: 1 }), survivor(2)]).matched,
        gap,
        ...(Object.keys(spend).length > 0 ? { intake: 0, spend } : {}),
    });
    /** @param {number} matched @param {number} anyStart @returns {any} a readable seed with those gaps */
    const seed = (matched, anyStart) => ({ readable: true, matched: split(matched), anyStart: split(anyStart) });
    const twelve = (/** @type {number} */ m, /** @type {number} */ a) => Array.from({ length: 12 }, () => seed(m, a));

    it('holds at a quarter off the median gap and refuses under it, naming the part to read next', () => {
        expect(CONTRAST_BARS).toEqual({ reduction: 0.25, seeds: 12, agree: 0.75 });
        expect(startVerdict(twelve(75, 100)).verdict).toBe('holds');
        expect(startVerdict(twelve(76, 100)).line).toMatch(/refused.*intake leads the matched gap in 12 of 12/);
        expect(startVerdict(twelve(130, 100)).verdict).toBe('refused');
    });
    it('has no verdict under twelve readable seeds, on a split of directions or on a gap with no ratio', () => {
        const unread = { ...seed(10, 100), readable: false };
        expect(startVerdict([...twelve(10, 100).slice(1), unread]).line).toMatch(/no verdict: 11 of 12 seeds readable/);
        const torn = [...twelve(10, 100).slice(4), ...twelve(110, 100).slice(8)];
        expect(startVerdict(torn).line).toMatch(/falls on 8 and rises on 4 of 12.*do not agree/);
        expect(startVerdict(twelve(-5, -10)).line).toMatch(/not positive/);
        expect(startVerdict([]).verdict).toBe('no verdict');
    });
    it('names the largest positive part, and none when every part is in the starved hunters favour', () => {
        const spend = Object.fromEntries(Object.keys(split(1).spend ?? {}).map((name) => [name, -1]));
        expect(leaderOf(/** @type {any} */ ({ matched: split(1, { ...spend, miss: 4 }) }))).toBe('miss');
        expect(leaderOf(/** @type {any} */ ({ matched: split(1, spend) }))).toBeNull();
        expect(leaderOf(/** @type {any} */ ({ matched: null }))).toBeNull();
        const none = twelve(90, 100).map((s) => ({ ...s, matched: split(90, spend) }));
        expect(startVerdict(none).line).toMatch(/no part of the matched gap leads.*best none, 12 of 12/);
        const some = none.map((s, i) => (i < 5 ? { ...s, matched: split(90, { ...spend, miss: 4 }) } : s));
        expect(startVerdict(some).line).toMatch(/best none, 7 of 12/);
    });
});
