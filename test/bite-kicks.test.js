import { describe, expect, it } from 'vitest';
import {
    addBirth,
    addBite,
    addKickReading,
    classify,
    createCheck,
    createKickGroup,
    createKickReading,
    kickVerdicts,
    recomputedKick,
    termGaps,
    verdictParent,
    verdictSmall,
    verdictTarget,
} from '../scripts/lib/bite-kicks.mjs';

/** @param {Record<string, number>} [over] @returns {import('../scripts/lib/bite-kicks.mjs').Bite} a bite whose booked kick matches its factors */
function bite(over = {}) {
    const b = {
        age: 100,
        biteCost: 2,
        biterSize: 10,
        victimSize: 20,
        fullness: 1,
        kickMult: 1,
        kick: 0,
        gain: 50,
        ...over,
    };
    return { ...b, kick: over.kick ?? recomputedKick(b) };
}

/** @param {import('../scripts/lib/bite-kicks.mjs').Bite[]} bites @returns {{group: import('../scripts/lib/bite-kicks.mjs').KickGroup, check: import('../scripts/lib/bite-kicks.mjs').Check}} a group of them */
function groupOf(bites) {
    const into = { group: createKickGroup(), check: createCheck() };
    for (const b of bites) {
        addBite(into, b);
    }
    return into;
}

const many = (/** @type {number} */ n, /** @type {Record<string, number>} */ over) =>
    Array.from({ length: n }, () => bite(over));

describe('recomputedKick and classify', () => {
    it('is kickOf: biteCost x size ratio x fullness x kick multiplier', () => {
        expect(
            recomputedKick(bite({ biteCost: 3, biterSize: 10, victimSize: 5, fullness: 1.5, kickMult: 2 })),
        ).toBeCloseTo(4.5);
    });
    it('matches within 1%, and calls a miss, a zero or a non-finite factor what it is', () => {
        expect(classify(bite())).toBe('matched');
        expect(classify(bite({ kick: 4.03 }))).toBe('matched');
        expect(classify(bite({ kick: 4.1 }))).toBe('mismatched');
        expect(classify(bite({ kick: 0 }))).toBe('degenerate');
        expect(classify(bite({ biteCost: 0, kick: 0 }))).toBe('degenerate');
        expect(classify(bite({ biterSize: 0 }))).toBe('degenerate');
    });
});

describe('addBite', () => {
    it('adds only matched bites to the bin of their age, and counts every other kind', () => {
        const into = groupOf([bite({ age: 100 }), bite({ age: 600 }), bite({ kick: 9 })]);
        addBite(into, { age: 5, excluded: 'multi' });
        addBite(into, { age: 5, excluded: 'unattributed' });
        addBite(into, bite({ kick: 0 }));
        expect(Array.from(into.group.bites)).toEqual([1, 1, 0, 0]);
        expect(into.check).toEqual({ matched: 2, mismatched: 1, degenerate: 1, multi: 1, unattributed: 1 });
    });
});

describe('termGaps', () => {
    it('splits the log-kick gap into the terms: a smaller biter alone carries it all', () => {
        const starved = groupOf(many(3, { biterSize: 5 })).group;
        const lived = groupOf(many(2, { biterSize: 10 })).group;
        const g = termGaps(starved, lived);
        expect(g?.biter).toBeCloseTo(Math.log(2));
        expect([g?.biteCost, g?.victim, g?.fullness, g?.kickMult]).toEqual([0, 0, 0, 0]);
        expect(g?.logKick).toBeCloseTo(Math.log(2));
        expect(g?.termSum).toBeCloseTo(g?.logKick ?? NaN);
    });
    it('weights each age bin by the starved bites and adds up for mixed terms', () => {
        const starved = groupOf([
            ...many(3, { age: 100, victimSize: 10, fullness: 0.5 }),
            ...many(1, { age: 700, biterSize: 5, kickMult: 2 }),
        ]).group;
        const lived = groupOf([...many(5, { age: 100 }), ...many(5, { age: 700 })]).group;
        const g = termGaps(starved, lived);
        const bin0 = { victim: Math.log(0.5), fullness: Math.log(0.5) };
        const bin1 = { biter: Math.log(2), kickMult: Math.log(2) };
        expect(g?.bites).toBe(4);
        expect(g?.victim).toBeCloseTo((3 * bin0.victim) / 4);
        expect(g?.fullness).toBeCloseTo((3 * bin0.fullness) / 4);
        expect(g?.biter).toBeCloseTo(bin1.biter / 4);
        expect(g?.kickMult).toBeCloseTo(bin1.kickMult / 4);
        expect(g?.termSum).toBeCloseTo(g?.logKick ?? NaN, 10);
    });
    it('leaves out a bin one group has no bites in, and is null with no usable bin', () => {
        const starved = groupOf([
            ...many(2, { age: 100, biterSize: 5 }),
            ...many(9, { age: 2500, biterSize: 1 }),
        ]).group;
        const lived = groupOf(many(1, { age: 100 })).group;
        const g = termGaps(starved, lived);
        expect(g?.bites).toBe(2);
        expect(g?.biter).toBeCloseTo(Math.log(2));
        expect(termGaps(starved, createKickGroup())).toBeNull();
    });
});

describe('verdicts', () => {
    const small = () => [groupOf(many(3, { biterSize: 5 })).group, groupOf(many(3, { biterSize: 10 })).group];
    it('A5-small holds when the biter term carries at least half of the gap, and A5-target then refuses', () => {
        const [s, l] = small();
        expect(verdictSmall(s, l)).toMatchObject({ verdict: 'holds', ratio: expect.closeTo(1) });
        expect(verdictTarget(s, l).verdict).toBe('refused');
    });
    it('A5-target holds when the victim terms carry the gap, and A5-small then refuses', () => {
        const s = groupOf(many(3, { victimSize: 40, fullness: 1.2, kickMult: 1.5 })).group;
        const l = groupOf(many(3, {})).group;
        expect(verdictTarget(s, l).verdict).toBe('holds');
        expect(verdictSmall(s, l).verdict).toBe('refused');
    });
    it('refuses with the gap stated when the starved hunters kick no less, and has no data without a usable bin', () => {
        const [s, l] = small();
        const flipped = verdictSmall(l, s);
        expect(flipped.verdict).toBe('refused');
        expect(flipped.line).toMatch(/log-kick gap is -0\.69\d+, not above 0/);
        expect(verdictTarget(l, s).verdict).toBe('refused');
        expect(verdictSmall(createKickGroup(), createKickGroup()).verdict).toBe('no data');
        expect(verdictTarget(createKickGroup(), s).line).toMatch(/^A5-target: no data/);
    });
    it('A5-parent holds under 0.8, refuses at or over it, and has no data without births in both groups', () => {
        const [s, l] = [createKickGroup(), createKickGroup()];
        expect(verdictParent(s, l).verdict).toBe('no data');
        addBirth(l, { motherEnergy: 400, childShare: 0.5 });
        addBirth(l, { motherEnergy: 600, childShare: 0.5 });
        expect(verdictParent(s, l).verdict).toBe('no data');
        addBirth(s, { motherEnergy: 300, childShare: 0.39 });
        expect(verdictParent(s, l)).toMatchObject({ verdict: 'holds', ratio: expect.closeTo(0.78) });
        addBirth(s, { motherEnergy: 300, childShare: 0.41 });
        expect(verdictParent(s, l).verdict).toBe('refused');
        expect(kickVerdicts(s, l)).toHaveLength(3);
    });
});

describe('addKickReading', () => {
    it('pools the sums, the births and the check', () => {
        const a = createKickReading();
        const b = createKickReading();
        addBite({ group: a.starved, check: a.check }, bite());
        addBite({ group: b.starved, check: b.check }, bite({ age: 700 }));
        addBite({ group: b.starved, check: b.check }, bite({ kick: 0 }));
        addBirth(b.lived, { motherEnergy: 10, childShare: 0.5 });
        addKickReading(a, b);
        expect(Array.from(a.starved.bites)).toEqual([1, 1, 0, 0]);
        expect(a.check).toMatchObject({ matched: 2, degenerate: 1 });
        expect(a.lived.births).toEqual({ n: 1, motherEnergy: 10, childShare: 0.5 });
    });
});
