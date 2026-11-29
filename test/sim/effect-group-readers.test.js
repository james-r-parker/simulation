// The generated group readers against the dispatch read they replace (`levelOfEffect` and `bandLevels`, the naive
// reference): the same levels in the same row, and a sum that is 0 exactly when the dispatch read finds every level 0, on
// every body of running worlds at the defaults, at neutral numbers and with Phase 2 numbers and stacks on.

import { describe, expect, it } from 'vitest';
import { cloneWithNoisePolicy } from '../../js/sim/birth-policy.js';
import { createConfig } from '../../js/sim/config.js';
import { levelOfEffect } from '../../js/sim/effect-dispatch.js';
import { GROUP_READERS } from '../../js/sim/effect-group-readers.js';
import { BAND, bandLevels } from '../../js/sim/effect-levels.js';
import { LEVEL } from '../../js/sim/effect-refs.js';
import { GROUP, SYSTEM } from '../../js/sim/effects.js';
import { foldGroup } from '../../js/sim/effect-group.js';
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
