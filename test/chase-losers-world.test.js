import { describe, expect, it } from 'vitest';
import { CHASE_OUTCOME } from '../js/evo/chase-outcome.js';
import { CH_PREY, RAY_CHANNELS } from '../js/sim/brain-layout.js';
import { DEATH_CAUSE, EVENT, EVENT_STRIDE, EVENT_TYPE } from '../js/sim/events.js';
import { addKickFields } from './helpers/kick-world.js';
import { createLosersCollector, noteLoserChase, observeLosersTick } from '../scripts/lib/chase-losers-world.mjs';

const RAW = RAY_CHANNELS + 1;
const JUV = 100;

/** @returns {Record<string, any>} a world of one hunter (slot 0, spec 1) at age 10 */
function makeWorld() {
    return addKickFields({
        tick: 50,
        config: { rayCount: 1 },
        layout: { rawInputCount: RAW },
        alive: Uint8Array.of(1),
        spec: Uint8Array.of(1),
        huntBySpec: Uint8Array.of(0, 1),
        ageTicks: Float64Array.of(10),
        energy: Float64Array.of(5),
        birthSource: Uint8Array.of(0),
        ledgerKillEnergy: Float64Array.of(0),
        ledgerBiteGain: Float64Array.of(0),
        ledgerCarcass: Float64Array.of(0),
        ledgerStanding: Float64Array.of(0),
        ledgerMove: Float64Array.of(0),
        ledgerSprint: Float64Array.of(0),
        ledgerBiteCost: Float64Array.of(0),
        inputs: new Float32Array(RAW),
        events: { count: 0, data: new Float64Array(EVENT_STRIDE * 4) },
    });
}

const makeApproach = () => ({ phase: new Uint8Array(1), openedTick: new Float64Array(1).fill(-1) });
const collector = (burnIn = 0) => createLosersCollector({ maxAgents: 1, juvenileTicks: JUV }, burnIn);
const sum = (/** @type {Float64Array} */ a) => a.reduce((x, y) => x + y, 0);

/** @param {Record<string, any>} world @param {number} type @param {Record<string, number>} fields pushes an event */
function push(world, type, fields) {
    const o = world.events.count * EVENT_STRIDE;
    world.events.data[o] = type;
    for (const [offset, value] of Object.entries(fields)) {
        world.events.data[o + Number(offset)] = value;
    }
    world.events.count += 1;
}

const die = (/** @type {Record<string, any>} */ world, /** @type {number} */ cause) =>
    push(world, EVENT_TYPE.AGENT_DIED, {
        [EVENT.AGENT_DIED.SLOT]: 0,
        [EVENT.AGENT_DIED.CAUSE]: cause,
        [EVENT.AGENT_DIED.SPEC]: 1,
    });

/** @param {Record<string, any>} c @param {Record<string, any>} world resolves a caught chase opened 8 ticks ago (age 2 at its opening) */
const resolve = (c, world) =>
    noteLoserChase(c, world, { slot: 0, outcome: CHASE_OUTCOME.CAUGHT, openedTick: world.tick - 8 });

describe('noteLoserChase', () => {
    it('reads the age at the opening from the age now, and drops chases opened before burn-in or from juvenileTicks', () => {
        const world = makeWorld();
        const c = collector(40);
        resolve(c, world);
        expect(c.chases[0]).toEqual([{ age: 2, outcome: CHASE_OUTCOME.CAUGHT, ticks: 8 }]);
        world.tick = 45;
        resolve(c, world);
        expect(c.chases[0]).toHaveLength(1);
        world.tick = 60;
        world.ageTicks[0] = JUV + 20;
        resolve(c, world);
        expect(c.chases[0]).toHaveLength(1);
    });
});

describe('observeLosersTick on a hand-built world', () => {
    it('folds a starved death into starved, with its chases and last ticks', () => {
        const world = makeWorld();
        const c = collector();
        world.inputs[CH_PREY] = 1;
        observeLosersTick(c, world, makeApproach());
        resolve(c, world);
        die(world, DEATH_CAUSE.STARVED);
        observeLosersTick(c, world, makeApproach());
        expect([sum(c.starved.chases), c.lives, c.starvedExposure]).toEqual([
            1,
            { starved: 1, lived: 0 },
            { hunterTicks: 1, sightTicks: 1 },
        ]);
        expect(c.worldExposure).toEqual({ hunterTicks: 2, sightTicks: 2 });
    });
    it('does not fold a starvation before burn-in', () => {
        const world = makeWorld();
        const c = collector(60);
        die(world, DEATH_CAUSE.STARVED);
        observeLosersTick(c, world, makeApproach());
        expect(c.lives.starved).toBe(0);
    });
    it('folds into lived when the hunter reaches juvenileTicks, counts a later chase as lived, and does not starve it', () => {
        const world = makeWorld();
        const c = collector();
        observeLosersTick(c, world, makeApproach());
        resolve(c, world);
        world.ageTicks[0] = JUV;
        world.tick += 1;
        observeLosersTick(c, world, makeApproach());
        expect([sum(c.lived.chases), c.lives.lived]).toEqual([1, 1]);
        resolve(c, world);
        expect(sum(c.lived.chases)).toBe(2);
        world.ageTicks[0] = JUV + 1;
        observeLosersTick(c, world, makeApproach());
        expect(c.lives.lived).toBe(1);
        die(world, DEATH_CAUSE.STARVED);
        observeLosersTick(c, world, makeApproach());
        expect([c.lives.starved, sum(c.starved.chases)]).toEqual([0, 0]);
    });
    it('discards a juvenile killed before juvenileTicks, and a birth starts the slot clean', () => {
        const world = makeWorld();
        const c = collector();
        observeLosersTick(c, world, makeApproach());
        resolve(c, world);
        die(world, DEATH_CAUSE.EATEN);
        observeLosersTick(c, world, makeApproach());
        expect([sum(c.starved.chases), sum(c.lived.chases), c.chases[0].length]).toEqual([0, 0, 0]);
        world.events.count = 0;
        resolve(c, world);
        push(world, EVENT_TYPE.AGENT_BORN, { [EVENT.AGENT_BORN.SLOT]: 0 });
        observeLosersTick(c, world, makeApproach());
        expect([c.chases[0].length, c.rings.count[0]]).toEqual([0, 1]);
    });
    it('reads a dead slot as no hunter', () => {
        const world = makeWorld();
        const c = collector();
        observeLosersTick(c, world, makeApproach());
        world.alive[0] = 0;
        observeLosersTick(c, world, makeApproach());
        expect(c.rings.count[0]).toBe(0);
    });
});
