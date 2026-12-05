import { describe, expect, it } from 'vitest';
import { DEATH_CAUSE, EVENT, EVENT_STRIDE, EVENT_TYPE } from '../js/sim/events.js';
import { BIRTH_SOURCE } from '../js/sim/hunter-ledger.js';
import { RAY_CHANNELS } from '../js/sim/brain-layout.js';
import { addKickFields } from './helpers/kick-world.js';
import { createLosersCollector, observeLosersTick } from '../scripts/lib/chase-losers-world.mjs';

const JUV = 3000;

/** @returns {Record<string, any>} a world of one hunter (slot 0, spec 1) at age 0 with a growing ledger */
function makeWorld() {
    const world = /** @type {Record<string, any>} */ ({
        tick: 50,
        config: { rayCount: 1 },
        layout: { rawInputCount: RAY_CHANNELS + 1 },
        alive: Uint8Array.of(1),
        spec: Uint8Array.of(1),
        huntBySpec: Uint8Array.of(0, 1),
        ageTicks: Float64Array.of(0),
        energy: Float64Array.of(40),
        birthSource: Uint8Array.of(BIRTH_SOURCE.SPEC_FLIP),
        inputs: new Float32Array(RAY_CHANNELS + 1),
        events: { count: 0, data: new Float64Array(EVENT_STRIDE * 4) },
    });
    for (const name of [
        'ledgerKillEnergy',
        'ledgerBiteGain',
        'ledgerCarcass',
        'ledgerStanding',
        'ledgerMove',
        'ledgerSprint',
        'ledgerBiteCost',
    ]) {
        world[name] = Float64Array.of(0);
    }
    return addKickFields(world);
}

const approach = () => ({ phase: new Uint8Array(1), openedTick: new Float64Array(1).fill(-1) });
const collector = (burnIn = 0) => createLosersCollector({ maxAgents: 1, juvenileTicks: JUV }, burnIn);

/** @param {Record<string, any>} world @param {number} type @param {Record<string, number>} fields */
function push(world, type, fields) {
    const o = world.events.count * EVENT_STRIDE;
    world.events.data[o] = type;
    for (const [offset, value] of Object.entries(fields)) {
        world.events.data[o + Number(offset)] = value;
    }
    world.events.count += 1;
}

const born = (/** @type {Record<string, any>} */ w) => push(w, EVENT_TYPE.AGENT_BORN, { [EVENT.AGENT_BORN.SLOT]: 0 });
const die = (/** @type {Record<string, any>} */ w, /** @type {number} */ cause) =>
    push(w, EVENT_TYPE.AGENT_DIED, {
        [EVENT.AGENT_DIED.SLOT]: 0,
        [EVENT.AGENT_DIED.CAUSE]: cause,
        [EVENT.AGENT_DIED.SPEC]: 1,
    });

/**
 * Ages the hunter one tick, earning 1 kill energy and spending 2 standing energy per tick, and reads the tick.
 * @param {Record<string, any>} c the collector
 * @param {Record<string, any>} world the world
 */
function tickOnce(c, world) {
    world.tick += 1;
    world.ageTicks[0] += 1;
    world.ledgerKillEnergy[0] += 1;
    world.ledgerStanding[0] += 2;
    observeLosersTick(c, world, approach());
}

/**
 * Starts a life: a birth event, read on the birth tick.
 * @param {Record<string, any>} c the collector
 * @param {Record<string, any>} world the world
 */
function start(c, world) {
    born(world);
    world.ageTicks[0] = 1;
    observeLosersTick(c, world, approach());
    world.events.count = 0;
}

describe('the energy ledger in the chase-losers feed', () => {
    it('folds a starved life with its partial bin, its birth energy and source', () => {
        const world = makeWorld();
        const c = collector();
        start(c, world);
        for (let i = 0; i < 9; i++) {
            tickOnce(c, world);
        }
        die(world, DEATH_CAUSE.STARVED);
        world.alive[0] = 0;
        world.ledgerKillEnergy[0] = 0;
        observeLosersTick(c, world, approach());
        const { starved, lived } = c.ledger;
        expect([starved.lives, lived.lives, starved.ticks[0], starved.terms[0], starved.terms[3]]).toEqual([
            1, 0, 10, 9, 18,
        ]);
        expect([starved.birthSum, starved.sources[BIRTH_SOURCE.SPEC_FLIP]]).toEqual([40, 1]);
    });
    it('folds a lived life with all four bins at juvenileTicks, once', () => {
        const world = makeWorld();
        const c = collector();
        start(c, world);
        while (world.ageTicks[0] < JUV) {
            tickOnce(c, world);
        }
        tickOnce(c, world);
        die(world, DEATH_CAUSE.STARVED);
        observeLosersTick(c, world, approach());
        expect([c.ledger.lived.lives, c.ledger.starved.lives]).toEqual([1, 0]);
        expect(Array.from(c.ledger.lived.ticks)).toEqual([500, 500, 1000, 1000]);
    });
    it('discards a life that ends another way', () => {
        const world = makeWorld();
        const c = collector();
        start(c, world);
        tickOnce(c, world);
        die(world, DEATH_CAUSE.EATEN);
        observeLosersTick(c, world, approach());
        expect([c.ledger.starved.lives, c.ledger.lived.lives]).toEqual([0, 0]);
    });
    it('reads only lives born at or after burn-in, and a birth starts the slot clean', () => {
        const world = makeWorld();
        const c = collector(60);
        start(c, world);
        for (let i = 0; i < 4; i++) {
            tickOnce(c, world);
        }
        die(world, DEATH_CAUSE.STARVED);
        observeLosersTick(c, world, approach());
        expect(c.ledger.starved.lives).toBe(0);
        world.events.count = 0;
        world.alive[0] = 1;
        world.ageTicks[0] = 0;
        world.tick = 70;
        world.ledgerKillEnergy[0] = 0;
        world.ledgerStanding[0] = 0;
        world.energy[0] = 12;
        world.birthSource[0] = BIRTH_SOURCE.MATE_HUNTER;
        start(c, world);
        tickOnce(c, world);
        die(world, DEATH_CAUSE.STARVED);
        observeLosersTick(c, world, approach());
        expect([c.ledger.starved.lives, c.ledger.starved.birthSum, c.ledger.starved.ticks[0]]).toEqual([1, 12, 2]);
    });
    it('reads a spec-flip life from its birth: age and ledger start together', () => {
        const world = makeWorld();
        const c = collector();
        start(c, world);
        tickOnce(c, world);
        die(world, DEATH_CAUSE.STARVED);
        observeLosersTick(c, world, approach());
        expect([c.ledger.starved.sources[BIRTH_SOURCE.SPEC_FLIP], c.ledger.starved.ticks[0]]).toEqual([1, 2]);
    });
});
