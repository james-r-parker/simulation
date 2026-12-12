// The generated group readers against the dispatch read they replace (`levelOfEffect` and `bandLevels`, the naive
// reference): the same levels in the same row, and a sum that is 0 exactly when the dispatch read finds every level 0, on
// every body of running worlds at the defaults, at neutral numbers and with Phase 2 numbers and stacks on. Then the cold,
// stagger and rally matrix (status-effects T19d): each mix of the three on one planted pursuit, in the lanes both readers
// give, in the gate, in the energy spent and against the pack budget and its scripted scene.

import { describe, expect, it } from 'vitest';
import { ARENA_CENTRE, arenaConfig, stageArena } from '../../js/evo/chase-arena.js';
import { pursuerBrain } from '../../js/evo/chase-oracles.js';
import { signedPack } from '../../js/evo/effect-exposure.js';
import { MODEL_DEFAULTS } from '../../js/evo/role-budget-model.js';
import { packCheck } from '../../js/evo/role-budget-pack-check.js';
import { budgetPack } from '../../js/evo/role-budget-pack.js';
import { cloneWithNoisePolicy } from '../../js/sim/birth-policy.js';
import { createConfig } from '../../js/sim/config.js';
import { levelOfEffect } from '../../js/sim/effect-dispatch.js';
import { GROUP_READERS } from '../../js/sim/effect-group-readers.js';
import { BAND, bandLevels } from '../../js/sim/effect-levels.js';
import { LEVEL } from '../../js/sim/effect-refs.js';
import { stepChilled } from '../../js/sim/effect-chilled.js';
import { foldGroup } from '../../js/sim/effect-group.js';
import {
    EFFECT,
    GATE,
    GROUP,
    LANE_ID,
    SYSTEM,
    costFactors,
    fadeEffects,
    gateOpen,
    liveIn,
    liveOf,
    motionFactors,
    raiseOn,
} from '../../js/sim/effects.js';
import { tickCost } from '../../js/sim/energy.js';
import { createWorld } from '../../js/sim/spawn.js';
import { step } from '../../js/sim/step.js';

const NEUTRAL = { coldStackRate: 0, rallyThrust: 0, rallyBurn: 0, staggerThrust: 0 };
const ON = { woundThrust: 0.1, panicThrust: 0.2, panicBurn: 0.1, huddleWarmth: 0.1, alertBoost: 0.1 };

/**
 * @param {any} world the world
 * @param {number} slot the agent slot
 * @param {any} group a group
 * @returns {{levels: number[], any: number}} the levels the dispatch read leaves for the group's effects, and 1 when any is not 0
 */
function naiveRead(world, slot, group) {
    const levels = new Array(group.levels.length).fill(0);
    let any = 0;
    for (const e of group.effects) {
        levelOfEffect(world, slot, e);
        levels[e] = LEVEL[0];
        any |= LEVEL[0] !== 0 ? 1 : 0;
    }
    if (group.banded) {
        bandLevels(world, slot);
        group.band.forEach((/** @type {number} */ e, /** @type {number} */ k) => {
            if (e >= 0) {
                levels[e] = BAND[k];
                any |= BAND[k] !== 0 ? 1 : 0;
            }
        });
    }
    return { levels, any };
}

/**
 * @param {Record<string, any>} over config overrides
 * @returns {{compared: number, differ: string[]}} the group reads compared, and each that differs from the dispatch read
 */
function compareRun(over) {
    const policy = cloneWithNoisePolicy();
    const world = createWorld(createConfig({ seed: 11, initialAgents: 40, maxAgents: 60, ...over }), policy);
    let compared = 0;
    /** @type {string[]} */
    const differ = [];
    for (let t = 0; t < 50; t++) {
        step(world, policy);
        for (let slot = 0; slot < world.alive.length; slot++) {
            if (world.alive[slot] !== 1) {
                continue;
            }
            for (let row = 0; row < world.effectStacks.length; row++) {
                world.effectStacks[row][slot] = (slot + t + row) % 4 === 0 ? 1 + ((slot + row) % 3) : 0;
            }
            for (const code of Object.values(GROUP)) {
                const group = world.effectGroups[code];
                const want = naiveRead(world, slot, group);
                const sum = GROUP_READERS[code](world, slot, group);
                const same = want.levels.every((level, e) => group.on[e] === 0 || group.levels[e] === level);
                if (!same || (sum === 0) !== (want.any === 0)) {
                    differ.push(`group ${code} of slot ${slot} at tick ${t}`);
                }
                compared += 1;
            }
            world.effectStacks.forEach((/** @type {Float64Array} */ row) => (row[slot] = 0));
        }
    }
    return { compared, differ };
}

/**
 * @param {boolean} on whether every effect is read
 * @param {boolean} [banded] whether the group reads a temperature effect
 * @returns {any} a group row that reads every effect (`on` all 1) or none, with a temperature band
 */
function allGroup(on, banded = true) {
    return { on: new Uint8Array(40).fill(on ? 1 : 0), levels: new Float64Array(40), banded };
}

describe('GROUP_READERS', () => {
    it('read every effect of the group when all are on, and none when all are off', () => {
        const world = createWorld(createConfig({ seed: 3, initialAgents: 40, maxAgents: 60 }), cloneWithNoisePolicy());
        world.effectStacks.forEach((/** @type {Float64Array} */ row) => (row[0] = 2));
        for (const read of GROUP_READERS) {
            const off = allGroup(false);
            expect(read(world, 0, off)).toBe(0);
            expect(off.levels.every((/** @type {number} */ level) => level === 0)).toBe(true);
            expect(read(world, 0, allGroup(true))).toBeGreaterThan(0);
            expect(read(world, 0, allGroup(true, false))).toBeGreaterThan(0);
        }
    });

    it('fold the same group through the dispatch loop when the group has no generated reader', () => {
        const policy = cloneWithNoisePolicy();
        const world = createWorld(createConfig({ seed: 11, initialAgents: 30, maxAgents: 50, ...ON }), policy);
        for (let t = 0; t < 30; t++) {
            step(world, policy);
        }
        for (const [code, temperature] of [...Object.values(GROUP), ...Object.values(GROUP)].map((c, i) => [
            c,
            i < 3 ? -40 : 400,
        ])) {
            world.temperature[0] = temperature;
            const group = world.effectGroups[code];
            foldGroup(SYSTEM.dispatch, world, 0, code);
            const fast = { any: group.any, live: Array.from(group.live) };
            const { read } = group;
            group.read = null;
            foldGroup(SYSTEM.dispatch, world, 0, code);
            group.read = read;
            expect({ any: group.any, live: Array.from(group.live) }).toEqual(fast);
        }
    });

    it.each([
        ['the defaults', {}],
        ['neutral numbers', NEUTRAL],
        ['Phase 2 numbers on', ON],
    ])('read the levels of the dispatch read at %s', (_name, over) => {
        const { compared, differ } = compareRun(over);
        expect(differ).toEqual([]);
        expect(compared).toBeGreaterThan(300);
    });
});

/** The two bodies of the pursuit. */
const HUNTER = 0;
const PREY = 1;
/** The adopted numbers the matrix is worked out by hand from; the config test below holds them to the defaults. */
const ADOPTED = { rallyThrust: 0.1, rallyBurn: 4, coldStackRate: 0.5, staggerThrust: 0.5 };

/** @typedef {{rallied: number, chilled: number, staggered: number}} Mix stacks of each effect */

/** @type {Mix[]} every mix: no rally to the cap, no cold or the cap, staggered or not */
const MIXES = [0, 1].flatMap((staggered) =>
    [0, 10].flatMap((chilled) => [0, 1, 2, 3].map((rallied) => ({ rallied, chilled, staggered }))),
);

/** @returns {{world: any, policy: any}} a hunter of nerve 1 and a still forager 500 px ahead of it, in the empty arena */
function pursuit() {
    const { x, y } = ARENA_CENTRE;
    const staged = stageArena(arenaConfig({}), [
        { spec: 1, x, y, angle: 0 },
        { spec: 0, x: x + 500, y, angle: 0 },
    ]);
    staged.world.lanes.nerve[HUNTER] = 1;
    return staged;
}

/**
 * Sets the hunter's stacks, with timers that outlast a tick.
 * @param {any} world the world
 * @param {Mix} mix the stacks
 * @returns {void}
 */
function plant(world, mix) {
    for (const [name, level] of Object.entries(mix)) {
        const row = world.effectStacks.indexOf(world[`effect.${name}.stacks`]);
        world.effectStacks[row][HUNTER] = level;
        world.effectTicks[row][HUNTER] = name === 'chilled' || level === 0 ? 0 : 99;
        world.effectLive[row] = level > 0 ? 1 : 0;
    }
}

/**
 * @param {any} world the world
 * @param {any} still the same world with no stacks on the hunter
 * @returns {{passiveLoss: number, maxThrust: number}} each lane over its value with no stacks, by the scalar reader, which the
 *   generated group path must equal to the bit
 */
function factors(world, still) {
    motionFactors(world, HUNTER);
    expect(liveIn(world, HUNTER, GROUP.MOTION, LANE_ID.maxThrust)).toBe(liveOf(world, HUNTER, 'maxThrust'));
    costFactors(world, HUNTER);
    expect(liveIn(world, HUNTER, GROUP.COST, LANE_ID.passiveLoss)).toBe(liveOf(world, HUNTER, 'passiveLoss'));
    const over = (/** @type {string} */ lane) => liveOf(world, HUNTER, lane) / liveOf(still, HUNTER, lane);
    return { passiveLoss: over('passiveLoss'), maxThrust: over('maxThrust') };
}

/**
 * Runs the pursuit with the stacks and the temperature held, so only the mix differs between runs.
 * @param {Mix} mix the hunter's stacks
 * @returns {{peak: number, spent: number, bite: number}} its top speed and the energy it spent over the first 30 ticks, before
 *   any run reaches the prey, and the tick of its first bite (`Infinity` for none in 90)
 */
function chase(mix) {
    const { world, policy } = pursuit();
    const brain = pursuerBrain({ pursuer: HUNTER, evader: PREY, sprint: true });
    const temperature = world.temperature[HUNTER];
    const start = world.energy[HUNTER];
    const out = { peak: 0, spent: 0, bite: Infinity };
    for (let n = 1; n <= 90 && out.bite === Infinity; n++) {
        plant(world, mix);
        world.temperature[HUNTER] = temperature;
        step(world, policy, { brain });
        if (n <= 30) {
            out.peak = Math.max(out.peak, Math.sqrt(world.vx[HUNTER] ** 2 + world.vy[HUNTER] ** 2));
            out.spent = start - world.energy[HUNTER];
        }
        out.bite = world.ledgerBiteGain[HUNTER] + world.ledgerKillEnergy[HUNTER] > 0 ? n : Infinity;
    }
    return out;
}

describe('the cold, stagger and rally matrix', () => {
    it('is worked out from the numbers the sim runs on', () => {
        expect(createConfig()).toMatchObject(ADOPTED);
    });

    it.each(MIXES)(
        'multiplies the lanes and closes the bite at $rallied rallied, $chilled chilled, $staggered staggered',
        (mix) => {
            const { world } = pursuit();
            plant(world, mix);
            const { passiveLoss, maxThrust } = factors(world, pursuit().world);
            expect(passiveLoss).toBeCloseTo((1 + 4 * mix.rallied) * (1 + 0.5 * mix.chilled), 9);
            expect(maxThrust).toBeCloseTo((1 + 0.1 * mix.rallied) * (1 - 0.5 * mix.staggered), 9);
            expect(gateOpen(world, HUNTER, GATE.BITE)).toBe(mix.staggered === 0);
        },
    );

    it('costs 78 times the passive lane at both caps, and far less than that over the whole tick', () => {
        const still = pursuit().world;
        const { world } = pursuit();
        plant(world, { rallied: 3, chilled: 10, staggered: 0 });
        expect(factors(world, still).passiveLoss).toBeCloseTo(78, 9);
        world.vx[HUNTER] = still.vx[HUNTER] = 10;
        const ratio = tickCost(world, HUNTER) / tickCost(still, HUNTER);
        expect(ratio).toBeGreaterThan(1);
        expect(ratio).toBeLessThan(78 / 2);
    });

    it('holds through the cap, the expiry and the recovery, by both readers', () => {
        const still = pursuit().world;
        const { world } = pursuit();
        const { rallyTicks, staggerTicks, coldRecoverTicks } = world.config;
        const passive = () => factors(world, still).passiveLoss;
        for (let n = 0; n < 10; n++) {
            expect(raiseOn(world, HUNTER, EFFECT.CHILLED, 0)).toBe(true);
        }
        expect(raiseOn(world, HUNTER, EFFECT.CHILLED, 0)).toBe(false);
        expect(passive()).toBeCloseTo(6, 9);
        for (const [accepted, factor] of /** @type {[boolean, number][]} */ ([
            [true, 5],
            [true, 9],
            [true, 13],
            [false, 13],
        ])) {
            expect(raiseOn(world, HUNTER, EFFECT.RALLIED, PREY)).toBe(accepted);
            expect(passive()).toBeCloseTo(6 * factor, 9);
        }
        raiseOn(world, HUNTER, EFFECT.STAGGERED, PREY);
        for (let t = 1; t <= rallyTicks; t++) {
            fadeEffects(world);
            expect(gateOpen(world, HUNTER, GATE.BITE), `tick ${t}`).toBe(t >= staggerTicks);
            expect(passive(), `tick ${t}`).toBeCloseTo(t < rallyTicks ? 78 : 6, 9);
        }
        expect(factors(world, still).maxThrust).toBe(1);
        world.temperature[HUNTER] = still.temperature[HUNTER] = world.lanes.temperatureOptimalMin[HUNTER];
        for (let left = 9; left >= 0; left--) {
            for (let t = 0; t < coldRecoverTicks; t++) {
                stepChilled(world, HUNTER);
            }
            expect(passive()).toBeCloseTo(1 + 0.5 * left, 9);
        }
    });

    it('chases faster and pays more with each rally, pays more when cold, and never bites while staggered', () => {
        const runs = MIXES.map((mix) => ({ mix, ...chase(mix) }));
        const at = (/** @type {Mix} */ mix) =>
            /** @type {typeof runs[number]} */ (
                runs.find((r) => Object.entries(mix).every(([k, v]) => /** @type {any} */ (r.mix)[k] === v))
            );
        for (const run of runs) {
            const { mix } = run;
            if (mix.rallied > 0) {
                const fewer = at({ ...mix, rallied: mix.rallied - 1 });
                expect(run.peak, JSON.stringify(mix)).toBeGreaterThan(fewer.peak);
                expect(run.spent, JSON.stringify(mix)).toBeGreaterThan(fewer.spent);
            }
            if (mix.chilled > 0) {
                expect(run.spent, JSON.stringify(mix)).toBeGreaterThan(at({ ...mix, chilled: 0 }).spent);
            }
            expect(run.bite === Infinity, JSON.stringify(mix)).toBe(mix.staggered === 1);
        }
    });
});

describe('the pack margin over the matrix', () => {
    const config = arenaConfig({});
    const lone = chase({ rallied: 0, chilled: 0, staggered: 0 });

    it.each(MIXES)('has the sign of the pursuit at $rallied rallied, $chilled chilled, $staggered staggered', (mix) => {
        const pack = budgetPack(config, MODEL_DEFAULTS, { levels: mix });
        const { margin } = signedPack(pack);
        const first = chase(mix).bite;
        // A margin under 1 px is under a tick of any of these hunters, so the two arrive together.
        const sign = Math.abs(margin) < 1 ? 0 : Math.sign(margin);
        expect(sign).toBe(first === lone.bite ? 0 : Math.sign(lone.bite - first));
        expect(pack.packGain).toBe(Math.max(0, margin));
    });

    it('agrees with the scripted pack at the one stack a call gives', () => {
        expect(packCheck(config, MODEL_DEFAULTS).drift).toBe(0);
    });
});
