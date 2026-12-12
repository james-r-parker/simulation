import { describe, expect, it } from 'vitest';
import { createArchive, ELITE, placeOf, seedArchive } from '../js/evo/archive.js';
import { WELFORD_STRIDE, welfordAdd } from '../js/evo/welford.js';
import { brainLayout, OUTPUT_INDEX } from '../js/sim/brain-layout.js';
import { createConfig } from '../js/sim/config.js';
import { SPEC } from '../js/sim/specs.js';
import { createJawFeed, championStrikes, readJawHunter } from '../scripts/lib/chase-losers-empty-jaw-world.mjs';
import { addKickFields } from './helpers/kick-world.js';

/** @returns {Record<string, any>} a world of one hunter, 10 ticks old at tick 50, holding BITE */
function makeWorld() {
    const world = addKickFields({ tick: 50, alive: Uint8Array.of(1), ageTicks: Float64Array.of(10) });
    world.parentA[0] = 7;
    world.outputs[OUTPUT_INDEX.BITE] = 1;
    return world;
}

describe('readJawHunter', () => {
    it('counts empty-jaw ticks, recoil ticks and landed bites apart, from the life of the genome', () => {
        const world = makeWorld();
        const feed = createJawFeed();
        readJawHunter(feed, world, { slot: 0, landed: 0, recoilBefore: 0 });
        world.tick = 51;
        world.jawsStamp[0] = 51;
        readJawHunter(feed, world, { slot: 0, landed: 2, recoilBefore: 0 });
        world.tick = 52;
        world.recoilEnergyLife[0] = 20;
        readJawHunter(feed, world, { slot: 0, landed: 0, recoilBefore: 0 });
        world.outputs[OUTPUT_INDEX.BITE] = 0;
        world.tick = 53;
        readJawHunter(feed, world, { slot: 0, landed: 0, recoilBefore: 20 });
        expect([...feed.values()]).toEqual([
            { id: 1, parentA: 7, parentB: 0, born: 40, last: 53, ticks: 4, blind: 2, recoils: 1, landed: 2 },
        ]);
    });

    it('opens a new life when the slot holds another genome', () => {
        const world = makeWorld();
        const feed = createJawFeed();
        readJawHunter(feed, world, { slot: 0, landed: 0, recoilBefore: 0 });
        world.genomeId[0] = 9;
        world.ageTicks[0] = 0;
        readJawHunter(feed, world, { slot: 0, landed: 0, recoilBefore: 40 });
        expect([...feed.values()].map((l) => [l.id, l.born, l.recoils])).toEqual([
            [1, 40, 0],
            [9, 50, 0],
        ]);
    });
});

describe('championStrikes', () => {
    it('is empty for a policy that keeps no archive', () => {
        expect(championStrikes({ policy: {} })).toEqual([]);
    });

    it('stages the arena, not the world, when it is given a whole config, as an eval report holds one', () => {
        const config = createConfig({});
        const layout = brainLayout(config);
        const archive = createArchive(layout);
        const weights = new Float32Array(layout.weightCount).fill(0.1);
        seedArchive(archive, { spec: SPEC.PREDATOR, cell: 3, id: 12, sigma: 0.1, weights });
        welfordAdd(archive.stats, placeOf(SPEC.PREDATOR, 3, ELITE) * WELFORD_STRIDE, 5);
        const strikes = championStrikes({ policy: { archive }, configOverrides: { ...config } });
        expect(strikes.map((s) => s.id)).toEqual([12]);
        expect(strikes).toEqual(championStrikes({ policy: { archive } }));
    });
});
