import { describe, expect, it } from 'vitest';
import {
    addBirth,
    addBite,
    createCheck,
    createKickGroup,
    createKickReading,
    recomputedKick,
} from '../scripts/lib/bite-kicks.mjs';
import {
    formatBirths,
    formatCheck,
    formatGaps,
    formatKickGroup,
    formatKickReading,
} from '../scripts/lib/bite-kicks-format.mjs';

const bite = (/** @type {Record<string, number>} */ over = {}) => {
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
    return { ...b, kick: recomputedKick(b) };
};

describe('formatCheck', () => {
    it('reports matched over read, and every exclusion', () => {
        const check = { ...createCheck(), matched: 9, mismatched: 1, degenerate: 2, multi: 3, unattributed: 4 };
        const line = formatCheck(check);
        expect(line).toContain('9 of 10 single bites');
        expect(line).toContain('(90.0%)');
        expect(line).toMatch(/1 mismatched, 2 with a non-positive factor or kick, 3 several bites .*, 4 gains/);
        expect(formatCheck(createCheck())).toContain('0 of 0');
    });
});

describe('the tables', () => {
    it('prints one row per age bin with the means, and dashes for an empty bin', () => {
        const group = createKickGroup();
        addBite({ group, check: createCheck() }, bite({ age: 600, biterSize: 8 }));
        const rows = formatKickGroup('starved', group);
        expect(rows).toHaveLength(5);
        expect(rows[1]).toContain('-');
        expect(rows[2]).toMatch(/500-1000\s+1\s+5\.000 \/ 50\.000\s+8\.000 \/ 20\.000\s+1\.000 \/ 1\.000/);
    });
    it('prints the gap with the terms and says so when no bin is usable', () => {
        const starved = createKickGroup();
        const lived = createKickGroup();
        expect(formatGaps(starved, lived)[0]).toMatch(/no age bin has both/);
        addBite({ group: starved, check: createCheck() }, bite({ biterSize: 5 }));
        addBite({ group: lived, check: createCheck() }, bite());
        expect(formatGaps(starved, lived)[0]).toContain(
            'log-kick gap (starved minus lived, weighted by 1 starved bites',
        );
        expect(formatGaps(starved, lived)[0]).toContain('biter size 0.6931');
    });
    it('prints the birth means, with dashes for none', () => {
        const group = createKickGroup();
        expect(formatBirths('lived', group)).toBe(
            'lived births: 0, mother energy before the gift -, mother childShare -',
        );
        addBirth(group, { motherEnergy: 300, childShare: 0.4 });
        expect(formatBirths('starved', group)).toBe(
            'starved births: 1, mother energy before the gift 300.000, mother childShare 0.400',
        );
        expect(formatKickReading(createKickReading()).length).toBeGreaterThan(10);
    });
});
