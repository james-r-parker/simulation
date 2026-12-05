import { describe, expect, it } from 'vitest';
import { DEATH_CAUSE, EVENT, EVENT_STRIDE, EVENT_TYPE } from '../js/sim/events.js';
import {
    clearKickSlot,
    collectBites,
    createKickFeed,
    noteKickBirth,
    readKickHunter,
    settleKicks,
    snapshotKickFeed,
} from '../scripts/lib/bite-kicks-world.mjs';
import { addKickFields } from './helpers/kick-world.js';

const JUV = 3000;

/** @returns {Record<string, any>} a world of a hunter (slot 0), two prey (slots 1, 2) and a mother (slot 3), at tick 50 */
function makeWorld() {
    const world = addKickFields(
        {
            tick: 50,
            alive: Uint8Array.of(1, 1, 1, 1),
            ageTicks: Float64Array.of(10, 10, 10, 10),
            energy: Float64Array.of(40, 60, 100, 200),
            ledgerBiteCost: new Float64Array(4),
            ledgerBiteGain: new Float64Array(4),
            ledgerKillEnergy: new Float64Array(4),
            events: { count: 0, data: new Float64Array(EVENT_STRIDE * 4) },
        },
        4,
    );
    world.size.set([8, 16, 20, 30]);
    return world;
}

/** The feed with slot 0 born at tick 50 (burn-in 0), then the snapshot the feed phase would find. */
function start(world = makeWorld()) {
    const f = createKickFeed({ maxAgents: 4, juvenileTicks: JUV }, 0);
    noteKickBirth(f, world, 0);
    snapshotKickFeed(f, world);
    return { f, world };
}

/** @param {Record<string, any>} world @param {number} victim @param {number} biter @param {{kick: number, gain: number}} paid a landed bite the sim booked */
function land(world, victim, biter, { kick, gain }) {
    world.bittenTimer[victim] = 1;
    world.lastBiter[victim] = world.genomeId[biter];
    world.ledgerBiteCost[biter] += kick;
    world.ledgerBiteGain[biter] += gain;
}

const tick = (/** @type {Record<string, any>} */ f, /** @type {Record<string, any>} */ world) => {
    collectBites(f, world);
    readKickHunter(f, world, 0);
};

describe('the bite of a live victim', () => {
    it('reads the factors from the snapshot, and the kick and gain from the ledger over the tick', () => {
        const { f, world } = start();
        // kickOf: biteCost 2 x (16 / 8) x (0.5 + 60 / 100) x kickMult 1 = 4.4
        land(world, 1, 0, { kick: 4.4, gain: 25 });
        world.size[1] = 15;
        world.energy[1] = 35;
        tick(f, world);
        expect(f.bites[0]).toEqual([
            { age: 10, biteCost: 2, biterSize: 8, victimSize: 16, fullness: 1.1, kickMult: 1, kick: 4.4, gain: 25 },
        ]);
        settleKicks(f, 0, 'starved');
        expect(f.check).toMatchObject({ matched: 1, mismatched: 0 });
        expect(Array.from(f.starved.bites)).toEqual([1, 0, 0, 0]);
    });
    it('counts a booked kick the factors do not give as mismatched, and leaves it out of the group', () => {
        const { f, world } = start();
        land(world, 1, 0, { kick: 9, gain: 25 });
        tick(f, world);
        settleKicks(f, 0, 'lived');
        expect(f.check).toMatchObject({ matched: 0, mismatched: 1 });
        expect(Array.from(f.lived.bites)).toEqual([0, 0, 0, 0]);
    });
});

describe('a fatal bite', () => {
    it('is found from the eaten record, with the victim read from the snapshot and the kill energy as the gain', () => {
        const { f, world } = start();
        world.alive[2] = 0;
        world.ledgerKillEnergy[0] += 70;
        const o = 0;
        // biteCost 2 x (20 / 8) x (0.5 + 100 / 100) = 7.5, booked 7.5
        world.ledgerBiteCost[0] += 7.5;
        world.events.data[o] = EVENT_TYPE.AGENT_DIED;
        world.events.data[o + EVENT.AGENT_DIED.SLOT] = 2;
        world.events.data[o + EVENT.AGENT_DIED.CAUSE] = DEATH_CAUSE.EATEN;
        world.events.data[o + EVENT.AGENT_DIED.BY] = world.genomeId[0];
        world.events.count = 1;
        tick(f, world);
        expect(f.bites[0]).toEqual([
            { age: 10, biteCost: 2, biterSize: 8, victimSize: 20, fullness: 1.5, kickMult: 1, kick: 7.5, gain: 70 },
        ]);
    });
});

describe('what cannot be read', () => {
    it('excludes and counts a hunter with two bites in one tick', () => {
        const { f, world } = start();
        land(world, 1, 0, { kick: 4, gain: 10 });
        land(world, 2, 0, { kick: 4, gain: 10 });
        tick(f, world);
        expect(f.bites[0]).toEqual([{ age: 10, excluded: 'multi' }]);
        settleKicks(f, 0, 'starved');
        expect(f.check.multi).toBe(1);
    });
    it('counts a gain with no bite found, and nothing for a tick of only a recoil', () => {
        const { f, world } = start();
        world.ledgerBiteCost[0] += 3;
        tick(f, world);
        expect(f.bites[0]).toEqual([]);
        world.ledgerBiteGain[0] += 12;
        tick(f, world);
        expect(f.bites[0]).toEqual([{ age: 10, excluded: 'unattributed' }]);
    });
    it('reads a bite only for a life born at or after burn-in and under juvenileTicks of age, and not after a settle', () => {
        const { f, world } = start();
        land(world, 1, 0, { kick: 4.4, gain: 25 });
        world.ageTicks[0] = JUV;
        tick(f, world);
        expect(f.bites[0]).toEqual([]);
        const early = createKickFeed({ maxAgents: 4, juvenileTicks: JUV }, 100);
        noteKickBirth(early, world, 0);
        snapshotKickFeed(early, world);
        world.ageTicks[0] = 10;
        collectBites(early, world);
        readKickHunter(early, world, 0);
        expect(early.bites[0]).toEqual([]);
        settleKicks(f, 0, 'starved');
        expect(f.check.matched).toBe(0);
    });
    it('forgets a slot cleared when its life ends', () => {
        const { f, world } = start();
        land(world, 1, 0, { kick: 4.4, gain: 25 });
        tick(f, world);
        clearKickSlot(f, 0);
        settleKicks(f, 0, 'starved');
        expect(f.check.matched).toBe(0);
    });
});

describe('a birth', () => {
    it('reads the mother energy before the gift (hers after plus the child) and her childShare, folded when the life settles', () => {
        const world = makeWorld();
        world.parentA[0] = world.genomeId[3];
        world.parentSlotA[0] = 3;
        world.lanes.childEnergyShare[3] = 0.35;
        const { f } = start(world);
        tick(f, world);
        settleKicks(f, 0, 'starved');
        expect(f.starved.births).toEqual({ n: 1, motherEnergy: 240, childShare: 0.35 });
        expect(f.lived.births.n).toBe(0);
    });
    it('reads no mother when the parent slot no longer holds the parent', () => {
        const world = makeWorld();
        world.parentA[0] = 99;
        world.parentSlotA[0] = 3;
        const { f } = start(world);
        tick(f, world);
        settleKicks(f, 0, 'lived');
        expect(f.lived.births.n).toBe(0);
    });
});
