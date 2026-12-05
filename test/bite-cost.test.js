import { describe, expect, it } from 'vitest';
import {
    addBiteReading,
    binField,
    binOfAge,
    createBiteGroup,
    createBiteReading,
    createBiteTrack,
    fieldTotal,
    foldBiteTrack,
    noteTick,
    resetBiteTrack,
    splitCheck,
} from '../scripts/lib/bite-cost.mjs';

/** @param {ReturnType<typeof createBiteTrack>} track @param {Partial<ReturnType<typeof createBiteTrack>['sample']>} s */
function tick(track, s) {
    Object.assign(track.sample, { age: 10, total: 0, recoil: 0, landed: false, empty: false }, s);
    noteTick(track, 0);
}

describe('binOfAge', () => {
    it('puts an edge tick in the bin it closes', () => {
        expect([0, 500, 501, 1000, 1001, 2000, 2001, 3000].map(binOfAge)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    });
});

describe('noteTick and foldBiteTrack', () => {
    it('splits a tick into landed kick, recoil and strike miss, and they add up to the booked cost', () => {
        const track = createBiteTrack(1);
        tick(track, { total: 5, landed: true });
        tick(track, { total: 21, recoil: 20, empty: true });
        tick(track, { total: 1, empty: true });
        tick(track, { total: 23, recoil: 20, landed: true });
        const group = createBiteGroup();
        foldBiteTrack(group, track, 0);
        expect(
            ['ticks', 'kick', 'recoil', 'miss', 'empty', 'recoils'].map((f) =>
                fieldTotal(group, /** @type {any} */ (f)),
            ),
        ).toEqual([4, 8, 40, 1 + 1, 2, 2]);
        expect(group.negative).toBe(0);
        expect(group.lives).toBe(1);
        expect(splitCheck({ starved: group, lived: createBiteGroup() }, 50)).toMatchObject({
            ok: true,
            kick: 8,
            recoil: 40,
            miss: 2,
        });
    });
    it('bins by age and clears the slot on a fold', () => {
        const track = createBiteTrack(1);
        tick(track, { age: 100, total: 2 });
        tick(track, { age: 2500, total: 3, landed: true });
        const group = createBiteGroup();
        foldBiteTrack(group, track, 0);
        expect([binField(group, 0, 'miss'), binField(group, 3, 'kick'), binField(group, 1, 'ticks')]).toEqual([
            2, 3, 0,
        ]);
        foldBiteTrack(group, track, 0);
        expect(fieldTotal(group, 'ticks')).toBe(2);
    });
    it('counts a clearly negative remainder, clamps it and ignores float noise', () => {
        const track = createBiteTrack(1);
        tick(track, { total: 19, recoil: 20 });
        tick(track, { total: 20 - 1e-12, recoil: 20 });
        const group = createBiteGroup();
        foldBiteTrack(group, track, 0);
        expect(group.negative).toBe(1);
        expect(fieldTotal(group, 'miss')).toBe(0);
        expect(splitCheck({ starved: group, lived: createBiteGroup() }, 39).ok).toBe(false);
    });
    it('fails the check when the split does not add up to the booked total', () => {
        const track = createBiteTrack(1);
        tick(track, { total: 4 });
        const group = createBiteGroup();
        foldBiteTrack(group, track, 0);
        expect(splitCheck({ starved: group, lived: createBiteGroup() }, 4.5).ok).toBe(false);
    });
    it('resets a slot', () => {
        const track = createBiteTrack(1);
        tick(track, { total: 4 });
        resetBiteTrack(track, 0);
        const group = createBiteGroup();
        foldBiteTrack(group, track, 0);
        expect(fieldTotal(group, 'ticks')).toBe(0);
    });
});

describe('addBiteReading', () => {
    it('adds both groups', () => {
        const a = createBiteReading();
        const b = createBiteReading();
        b.starved.sums[0] = 3;
        b.lived.lives = 2;
        b.lived.negative = 1;
        addBiteReading(a, b);
        addBiteReading(a, b);
        expect([a.starved.sums[0], a.lived.lives, a.lived.negative]).toEqual([6, 4, 2]);
    });
});
