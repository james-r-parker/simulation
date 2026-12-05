import { describe, expect, it } from 'vitest';
import { OUTPUT_COUNT, OUTPUT_INDEX } from '../js/sim/brain-layout.js';
import { binField, fieldTotal } from '../scripts/lib/bite-cost.mjs';
import {
    clearBiteCostSlot,
    createBiteCostFeed,
    readBiteCostHunter,
    settleBiteCost,
    snapshotBiteCostFeed,
} from '../scripts/lib/bite-cost-world.mjs';
import { addKickFields } from './helpers/kick-world.js';

/** @returns {Record<string, any>} a world of one hunter (slot 0) at tick 50, age 10, that has just stepped */
const makeWorld = () => addKickFields({ tick: 50, ageTicks: Float64Array.of(10), ledgerBiteCost: Float64Array.of(7) });

/** The feed after a first read (a life's first tick counts as costless), with the pre-feed snapshot taken. */
function started(world = makeWorld()) {
    const f = createBiteCostFeed({ maxAgents: 1 });
    snapshotBiteCostFeed(f, world);
    readBiteCostHunter(f, world, { slot: 0, landed: false });
    snapshotBiteCostFeed(f, world);
    return { f, world };
}
const hold = (/** @type {Record<string, any>} */ w) => (w.outputs[OUTPUT_INDEX.BITE] = 1);
const total = (/** @type {Record<string, any>} */ f, /** @type {any} */ field) => {
    settleBiteCost(f, 0, 'starved');
    return fieldTotal(f.starved, field);
};

describe('readBiteCostHunter', () => {
    it('counts the first tick as a tick with no cost, even when the snapshot is another life', () => {
        const world = makeWorld();
        const f = createBiteCostFeed({ maxAgents: 1 });
        readBiteCostHunter(f, world, { slot: 0, landed: false });
        expect([total(f, 'ticks'), fieldTotal(f.starved, 'miss')]).toEqual([1, 0]);
    });
    it('reads a recoil tick: the recoil diff, with the rest of the cost as a strike miss', () => {
        const { f, world } = started();
        world.tick += 1;
        world.ledgerBiteCost[0] += 21;
        world.recoilEnergyLife[0] += 20;
        readBiteCostHunter(f, world, { slot: 0, landed: false });
        expect([total(f, 'recoil'), fieldTotal(f.starved, 'miss'), fieldTotal(f.starved, 'recoils')]).toEqual([
            20, 1, 1,
        ]);
    });
    it('reads a strike-miss tick: BITE held, no body in the jaws', () => {
        const { f, world } = started();
        world.tick += 1;
        hold(world);
        world.ledgerBiteCost[0] += 1;
        readBiteCostHunter(f, world, { slot: 0, landed: false });
        expect([total(f, 'miss'), fieldTotal(f.starved, 'empty'), fieldTotal(f.starved, 'kick')]).toEqual([1, 1, 0]);
    });
    it('reads a landed-bite tick as a kick, with the jaws stamp of the tick just stepped', () => {
        const { f, world } = started();
        // `noteJaws` stamped tick + 1 while the world was at tick 50; `step` then made it 51
        world.jawsStamp[0] = 51;
        world.tick = 51;
        hold(world);
        world.ledgerBiteCost[0] += 4.4;
        readBiteCostHunter(f, world, { slot: 0, landed: true });
        expect([total(f, 'kick'), fieldTotal(f.starved, 'miss'), fieldTotal(f.starved, 'empty')]).toEqual([4.4, 0, 0]);
    });
    it('does not count BITE held with a stale stamp as in the jaws, nor an idle tick as empty', () => {
        const { f, world } = started();
        world.jawsStamp[0] = 51;
        world.tick = 52;
        hold(world);
        readBiteCostHunter(f, world, { slot: 0, landed: false });
        world.outputs[0 * OUTPUT_COUNT + OUTPUT_INDEX.BITE] = 0;
        world.tick = 53;
        readBiteCostHunter(f, world, { slot: 0, landed: false });
        expect([total(f, 'ticks'), fieldTotal(f.starved, 'empty')]).toEqual([3, 1]);
    });
    it('bins by age and clears a slot', () => {
        const { f, world } = started();
        world.ageTicks[0] = 600;
        readBiteCostHunter(f, world, { slot: 0, landed: false });
        clearBiteCostSlot(f, 0);
        settleBiteCost(f, 0, 'lived');
        expect(binField(f.lived, 1, 'ticks')).toBe(0);
        expect(f.lived.lives).toBe(1);
    });
});
