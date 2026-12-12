import { describe, expect, it } from 'vitest';
import {
    EMPTY_JAW_BARS,
    formatFifths,
    jawReading,
    jawVerdicts,
    pooledJawVerdicts,
    poolJawSeeds,
} from '../scripts/lib/chase-losers-empty-jaw.mjs';

const END = 100000;

/** @param {number} id @param {Partial<import('../scripts/lib/chase-losers-empty-jaw.mjs').JawLife>} [over] @returns {import('../scripts/lib/chase-losers-empty-jaw.mjs').JawLife} a dead hunter of 1000 ticks */
const life = (id, over = {}) => ({
    id,
    parentA: 0,
    parentB: 0,
    born: 20000,
    last: 21000,
    ticks: 1000,
    blind: 500,
    recoils: 10,
    landed: 5,
    ...over,
});

/** @param {import('../scripts/lib/chase-losers-empty-jaw.mjs').JawLife[]} lives @param {import('../scripts/lib/chase-losers-empty-jaw.mjs').Strike[]} [strikes] @returns {import('../scripts/lib/chase-losers-empty-jaw.mjs').JawSeed} a seed */
const seedOf = (lives, strikes = []) => ({ lives, strikes, endTick: END, juvenileTicks: 3000, burnIn: 10000 });

/** `n` mothers and a child each: the child's empty-jaw ticks are `child(mother's)`, its landed bites `landed(its own)`. */
const families = (
    /** @type {number} */ n,
    /** @type {(blind: number, i: number) => number} */ child,
    /** @type {(blind: number) => number} */ landed = () => 5,
) =>
    Array.from({ length: n }, (_, i) => {
        const blind = 100 + 20 * i;
        const own = child(blind, i);
        return [
            life(i + 1, { blind, born: 5000, recoils: i }),
            life(1001 + i, { parentA: i + 1, blind: own, landed: landed(own), recoils: (i * 7) % 5 }),
        ];
    }).flat();

const verdicts = (/** @type {import('../scripts/lib/chase-losers-empty-jaw.mjs').JawVerdict[]} */ v) =>
    v.map((x) => x.verdict);

describe('jawReading', () => {
    it('pairs a child with its mother only, and reads its share and recoils per 100 ticks', () => {
        const lives = [
            life(1, { blind: 600, recoils: 40, born: 5000 }),
            life(2, { blind: 900 }),
            life(3, { parentA: 1, blind: 200, recoils: 20 }),
        ];
        const r = jawReading(seedOf(lives));
        expect(r.empty).toMatchObject({ pairs: 1, parentBlind: 0.6, childBlind: 0.2 });
        expect(r.recoil).toMatchObject({ pairs: 1, parentBlind: 4, childBlind: 2 });
    });

    it('counts a life born from burn-in with a known outcome and at least 100 ticks', () => {
        const lives = [
            life(1),
            life(2, { born: 9999 }),
            life(3, { ticks: 99 }),
            life(4, { last: END, ticks: 500 }),
            life(5, { last: END, ticks: 3000 }),
        ];
        expect(jawReading(seedOf(lives)).lives).toBe(2);
    });

    it('reads the landed bites per 100 ticks of each fifth over its ticks, lowest share first', () => {
        const lives = [
            life(1, { blind: 900, landed: 9 }),
            life(2, { blind: 0, landed: 1 }),
            life(3, { blind: 100, landed: 2 }),
            life(4, { blind: 200, landed: 3 }),
            life(5, { blind: 300, landed: 4, ticks: 2000 }),
        ];
        const { pays } = jawReading(seedOf(lives));
        expect(pays.fifths.map((f) => f.landed)).toEqual([0.1, 0.2, 0.2, 0.3, 0.9]);
        expect(pays.fifths.map((f) => f.share)).toEqual([0, 0.1, 0.15, 0.2, 0.9]);
        expect(formatFifths(jawReading(seedOf(lives)))).toHaveLength(6);
    });

    it('gives the least-squares slope of landed bites on the share', () => {
        const lives = [0, 250, 500, 750].map((blind, i) => life(i + 1, { blind, landed: 2 + blind / 50 }));
        const { pays } = jawReading(seedOf(lives));
        expect(pays.correlation).toBeCloseTo(1, 10);
        expect(pays.slope).toBeCloseTo(2, 10);
    });
});

describe('jawVerdicts', () => {
    it('holds A7-inherits for a child that follows its mother and refuses it for one that does not', () => {
        const follows = jawVerdicts(jawReading(seedOf(families(30, (b) => b / 2))));
        const strays = jawVerdicts(jawReading(seedOf(families(30, (_, i) => (i % 2 === 0 ? 100 : 900)))));
        expect([follows[0].verdict, strays[0].verdict]).toEqual(['holds', 'refused']);
        expect(follows[1].verdict).toBe('refused');
    });

    it('holds A7-pays only when the lives that hold BITE more land more', () => {
        const pays = jawVerdicts(
            jawReading(
                seedOf(
                    families(
                        30,
                        (b) => b,
                        (b) => b / 10,
                    ),
                ),
            ),
        );
        const costs = jawVerdicts(
            jawReading(
                seedOf(
                    families(
                        30,
                        (b) => b,
                        (b) => 100 - b / 10,
                    ),
                ),
            ),
        );
        expect([pays[2].verdict, costs[2].verdict]).toEqual(['holds', 'refused']);
    });

    it('holds A7-reach when champions bite beyond reach nearly as often as in it', () => {
        const at = (/** @type {number} */ beyond) =>
            jawVerdicts(jawReading(seedOf([], [{ id: 1, reach: 1, beyond }])))[3].verdict;
        expect([at(1), at(0.76), at(0.75), at(0)]).toEqual(['holds', 'holds', 'refused', 'refused']);
    });

    it('gives no data without enough pairs, lives or champions, never a verdict', () => {
        expect(verdicts(jawVerdicts(jawReading(seedOf([]))))).toEqual(Array(4).fill('no data'));
        const few = seedOf(families(EMPTY_JAW_BARS.minPairs - 1, (b) => b));
        expect(verdicts(jawVerdicts(jawReading(few))).slice(0, 3)).toEqual(Array(3).fill('no data'));
    });

    it('gives no data when every share is the same, since no correlation exists', () => {
        const flat = jawVerdicts(jawReading(seedOf(families(30, () => 500))));
        expect([flat[0].verdict, flat[2].verdict]).toEqual(['no data', 'no data']);
    });
});

describe('pooling seeds', () => {
    it('keeps the same genome id of two seeds apart, and a censored life censored', () => {
        const a = seedOf([life(1, { born: 5000 }), life(2, { parentA: 1 })]);
        const b = { ...seedOf([life(2, { parentA: 1 }), life(3, { last: 50000, ticks: 500 })]), endTick: 50000 };
        const pooled = poolJawSeeds([a, b]);
        expect(new Set(pooled.lives.map((l) => l.id)).size).toBe(4);
        const r = jawReading(pooled);
        expect([r.lives, r.empty.pairs]).toEqual([2, 1]);
    });

    it('refuses a pooled verdict that leans on one seed', () => {
        const strong = seedOf(families(60, (b) => b));
        const weak = seedOf(families(30, (_, i) => (i % 2 === 0 ? 400 : 600)));
        const alone = pooledJawVerdicts([strong]);
        const leaning = pooledJawVerdicts([strong, weak, weak]);
        expect(alone[0].verdict).toBe('holds');
        expect(leaning[0].verdict).toBe('refused');
        expect(leaning[0].line).toMatch(/^A7-inherits refused: .*holds on 1 of 3 seeds with data \(bar: 3\)$/);
    });

    it('does not count a seed without data against a verdict', () => {
        const strong = seedOf(families(40, (b) => b));
        expect(pooledJawVerdicts([strong, seedOf([])])[0].line).toMatch(/holds on 1 of 1 seeds/);
    });
});
