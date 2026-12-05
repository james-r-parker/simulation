import { describe, expect, it } from 'vitest';
import {
    addLedgerReading,
    binEnergy,
    createLedgerGroup,
    createLedgerReading,
    createTrack,
    foldBirth,
    foldTrack,
    LEDGER_EDGES,
    meanBirthEnergy,
    readTrack,
    resetTrack,
    TERMS,
} from '../scripts/lib/energy-ledger.mjs';
import {
    formatLedgerGroup,
    ledgerVerdicts,
    rateReading,
    verdictBurn,
    verdictIncome,
    verdictStart,
} from '../scripts/lib/energy-ledger-verdict.mjs';
import { BIRTH_SOURCE } from '../js/sim/hunter-ledger.js';

/** @param {number} age @param {number} kill @param {number} standing @returns {Record<string, any>} a world of one slot with cumulative terms */
function worldAt(age, kill, standing) {
    const w = /** @type {Record<string, any>} */ ({ ageTicks: Float64Array.of(age) });
    for (const name of [
        'ledgerKillEnergy',
        'ledgerBiteGain',
        'ledgerCarcass',
        'ledgerStanding',
        'ledgerMove',
        'ledgerSprint',
        'ledgerBiteCost',
    ]) {
        w[name] = Float64Array.of(0);
    }
    w.ledgerKillEnergy[0] = kill;
    w.ledgerStanding[0] = standing;
    return w;
}

/**
 * A group with `ticks` and a kill (term 0) and a standing (term 3) total per bin.
 * @param {number[]} ticks per bin
 * @param {number[]} kill per bin
 * @param {number[]} standing per bin
 */
function group(ticks, kill, standing) {
    const g = createLedgerGroup();
    g.ticks.set(ticks);
    for (let b = 0; b < ticks.length; b++) {
        g.terms[b * TERMS.length] = kill[b];
        g.terms[b * TERMS.length + 3] = standing[b];
    }
    return g;
}

describe('track', () => {
    it('folds whole bins as the difference of edge snapshots', () => {
        const track = createTrack(2);
        for (const [age, kill, standing] of [
            [100, 1, 10],
            [500, 5, 50],
            [1000, 9, 70],
            [2000, 9, 170],
            [3000, 29, 270],
        ]) {
            readTrack(track, worldAt(age, kill, standing), 0);
        }
        const g = createLedgerGroup();
        foldTrack(g, track, 0);
        expect(Array.from(g.ticks)).toEqual([500, 500, 1000, 1000]);
        expect([0, 1, 2, 3].map((b) => binEnergy(g, b, 0, 1))).toEqual([5, 4, 0, 20]);
        expect([0, 1, 2, 3].map((b) => binEnergy(g, b, 3, 4))).toEqual([50, 20, 100, 100]);
        expect(g.lives).toBe(1);
    });
    it('takes the first tick at or past an edge, and every edge a jump passes', () => {
        const track = createTrack(1);
        readTrack(track, worldAt(502, 4, 0), 0);
        readTrack(track, worldAt(2400, 8, 0), 0);
        expect(track.next[0]).toBe(3);
        const g = createLedgerGroup();
        foldTrack(g, track, 0);
        expect(g.ticks[0]).toBe(502);
    });
    it('counts the partial bin a starved life died in, to its last tick read', () => {
        const track = createTrack(1);
        readTrack(track, worldAt(500, 5, 50), 0);
        readTrack(track, worldAt(740, 6, 80), 0);
        const g = createLedgerGroup();
        foldTrack(g, track, 0);
        expect(Array.from(g.ticks)).toEqual([500, 240, 0, 0]);
        expect([binEnergy(g, 1, 0, 1), binEnergy(g, 1, 3, 4), binEnergy(g, 2, 0, 7)]).toEqual([1, 30, 0]);
    });
    it('keeps slots apart and resets a slot', () => {
        const track = createTrack(2);
        readTrack(track, worldAt(600, 5, 50), 1);
        resetTrack(track, 1);
        expect([track.next[1], track.snap.every((x) => x === 0)]).toEqual([0, true]);
        expect(LEDGER_EDGES).toEqual([500, 1000, 2000, 3000]);
    });
});

describe('birth energy and readings', () => {
    it('means the birth energy and counts the sources', () => {
        const g = createLedgerGroup();
        foldBirth(g, { energy: 10, source: BIRTH_SOURCE.MATE_HUNTER });
        foldBirth(g, { energy: 20, source: BIRTH_SOURCE.SPEC_FLIP });
        expect([meanBirthEnergy(g), g.sources[BIRTH_SOURCE.SPEC_FLIP], g.sources[BIRTH_SOURCE.MATE]]).toEqual([
            15, 1, 0,
        ]);
        expect(meanBirthEnergy(createLedgerGroup())).toBeNaN();
    });
    it('adds readings', () => {
        const a = createLedgerReading();
        a.starved.lives = 1;
        a.lived.ticks[2] = 5;
        const total = createLedgerReading();
        addLedgerReading(total, a);
        addLedgerReading(total, a);
        expect([total.starved.lives, total.lived.ticks[2]]).toEqual([2, 10]);
    });
});

describe('verdicts', () => {
    const lived = group([100, 100, 0, 0], [10, 10, 0, 0], [20, 20, 0, 0]);

    it('A4-income holds under two thirds, refuses at it or above, over the bins the lived have ticks in', () => {
        const low = group([100, 100, 50, 0], [6, 6, 99, 0], [20, 20, 0, 0]);
        expect(rateReading(low, lived, [0, 3])).toEqual({ actual: 12, expected: 20, ratio: 0.6 });
        expect(verdictIncome(low, lived).verdict).toBe('holds');
        const equal = group([100, 100, 0, 0], [7, 7, 0, 0], [0, 0, 0, 0]);
        expect(verdictIncome(equal, lived).verdict).toBe('refused');
    });
    it('A4-burn holds over 1.25 and refuses at or under it', () => {
        const hot = group([100, 100, 0, 0], [0, 0, 0, 0], [30, 30, 0, 0]);
        expect(verdictBurn(hot, lived).verdict).toBe('holds');
        const same = group([100, 100, 0, 0], [0, 0, 0, 0], [25, 25, 0, 0]);
        expect(verdictBurn(same, lived).verdict).toBe('refused');
    });
    it('says no data with no lived ticks or a zero rate', () => {
        expect(verdictIncome(lived, createLedgerGroup()).verdict).toBe('no data');
        expect(verdictBurn(lived, group([100, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0])).verdict).toBe('no data');
    });
    it('A4-start compares the mean birth energy', () => {
        const s = createLedgerGroup();
        const l = createLedgerGroup();
        foldBirth(s, { energy: 5, source: 0 });
        foldBirth(l, { energy: 10, source: 0 });
        expect(verdictStart(s, l)).toMatchObject({ verdict: 'holds', ratio: 0.5 });
        foldBirth(s, { energy: 11, source: 0 });
        expect(verdictStart(s, l).verdict).toBe('refused');
        expect(verdictStart(createLedgerGroup(), l).verdict).toBe('no data');
        const zero = createLedgerGroup();
        foldBirth(zero, { energy: 0, source: 0 });
        expect(verdictStart(s, zero).verdict).toBe('no data');
    });
    it('gives the three lines in order, each naming its bar', () => {
        const lines = ledgerVerdicts({ starved: lived, lived }).map((v) => v.line);
        expect(lines.map((l) => l.split(/[ :]/)[0])).toEqual(['A4-income', 'A4-burn', 'A4-start']);
        expect(lines[0]).toMatch(/bar: under 0.67/);
        expect(lines[1]).toMatch(/bar: over 1.25/);
    });
});

describe('formatLedgerGroup', () => {
    it('prints a row per age bin and the birth line', () => {
        const g = group([100, 0, 0, 0], [10, 0, 0, 0], [20, 0, 0, 0]);
        foldBirth(g, { energy: 7, source: BIRTH_SOURCE.FLOOR });
        const out = formatLedgerGroup('lived', g);
        expect(out).toHaveLength(6);
        expect(out[1]).toMatch(/0-500\s+100\s+10.00 \/ 0.00 \/ 0.00\s+\|\s+20.00 \/ 0.00 \/ 0.00 \/ 0.00/);
        expect(out[2]).toMatch(/500-1000\s+0\s+- \/ - \/ -/);
        expect(out[5]).toMatch(/birth energy mean 7.00; sources: .*FLOOR 1/);
    });
});
