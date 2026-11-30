import { describe, expect, it } from 'vitest';
import { OUTPUT_COUNT, OUTPUT_INDEX, RAY_CHANNELS } from '../../js/sim/brain-layout.js';
import { createConfig } from '../../js/sim/config.js';
import { createRng, fork } from '../../js/sim/rng.js';
import { createWorld } from '../../js/sim/spawn.js';
import { actAll } from '../../js/sim/physics.js';
import { plainBrain } from '../../js/evo/plain-brain.js';
import { COMBAT_CONTROLLERS } from '../../js/evo/scripted-combat.js';
import { SCRIPTED_CONTROLLERS, SEEK_THRUST } from '../../js/evo/scripted.js';

const RAYS = 16;
const CH = { food: 1, threat: 2, prey: 3 };
const O = OUTPUT_INDEX;
const BODY = { bitten: 10, attackLeft: 19, attackRight: 20 };

/**
 * @param {keyof typeof COMBAT_CONTROLLERS} name the controller
 * @returns {{world: any, run: (w: any) => void}}
 */
function setup(name) {
    const config = createConfig({ seed: 1, initialAgents: 3, maxAgents: 6, minAgents: 0 });
    const world = createWorld(config, plainBrain);
    return { world, run: COMBAT_CONTROLLERS[name]({ world, rng: fork(createRng(1), 'scripted') }) };
}

/**
 * @param {any} world the world
 * @param {number} slot the agent
 * @param {number} k the ray
 * @param {number} channel the class channel
 * @returns {void}
 */
function hit(world, slot, k, channel) {
    const base = slot * world.layout.rawInputCount + k * RAY_CHANNELS;
    world.inputs[base] = 0.5;
    world.inputs[base + channel] = channel >= CH.threat ? 0.5 : 1;
}

/**
 * @param {any} world the world
 * @param {number} slot the agent
 * @param {number} offset the body input offset
 * @param {number} value the value
 * @returns {void}
 */
function body(world, slot, offset, value) {
    world.inputs[slot * world.layout.rawInputCount + RAYS * RAY_CHANNELS + offset] = value;
}

/**
 * @param {any} world the world
 * @param {number} slot the agent
 * @returns {number[]} the slot's output row
 */
function out(world, slot = 0) {
    return Array.from(world.outputs.subarray(slot * OUTPUT_COUNT, (slot + 1) * OUTPUT_COUNT));
}

/**
 * @param {number} inertia the `turnInertia`
 * @returns {{world: any, run: (w: any) => void}} a steeredFleer on a world whose bodies turn up to 1 rad a tick
 */
function inertial(inertia) {
    const config = createConfig({ seed: 1, initialAgents: 3, maxAgents: 6, minAgents: 0, turnInertia: inertia });
    const world = createWorld(config, plainBrain);
    world.lanes.maxTurn.fill(1);
    world.angle.fill(0);
    world.turnRate.fill(0);
    return { world, run: COMBAT_CONTROLLERS.steeredFleer({ world, rng: fork(createRng(1), 'scripted') }) };
}

describe('steeredFleer', () => {
    it('reaches the away heading in one tick under inertia, though the body carries a turn', () => {
        const { world, run } = inertial(0.25);
        world.turnRate[0] = 0.1;
        hit(world, 0, 7, CH.threat);
        run(world);
        actAll(world);
        // ray 7 is 157.5 degrees to the left; away is 22.5 degrees to the right (the output is the sine of the gap)
        // within the body's fat factor on the turn lane (`steer` divides by the base lane, the sim turns by the live one)
        expect(world.angle[0]).toBeCloseTo(-Math.sin(Math.PI / 8), 1);
        expect(out(world, 0)[O.SPRINT]).toBe(1);
    });

    it('holds a threat dead behind: the carried turn is cancelled where the fleer lets it carry on', () => {
        const { world, run } = inertial(0.25);
        world.turnRate[0] = 0.1;
        hit(world, 0, RAYS / 2, CH.threat);
        run(world);
        actAll(world);
        expect(Math.abs(world.angle[0])).toBeLessThan(0.002);
        const plain = inertial(0.25);
        plain.world.turnRate[0] = 0.1;
        hit(plain.world, 0, RAYS / 2, CH.threat);
        COMBAT_CONTROLLERS.fleer({ world: plain.world, rng: fork(createRng(1), 'scripted') })(plain.world);
        actAll(plain.world);
        expect(plain.world.angle[0]).toBeGreaterThan(0.02);
    });

    it('turns the fleer way at turnInertia 0 when the threat is to the side, and sprints', () => {
        const { world, run } = inertial(0);
        const plain = inertial(0);
        hit(world, 0, 5, CH.threat);
        hit(plain.world, 0, 5, CH.threat);
        run(world);
        COMBAT_CONTROLLERS.fleer({ world: plain.world, rng: fork(createRng(1), 'scripted') })(plain.world);
        expect(Math.sign(out(world, 0)[O.TURN])).toBe(Math.sign(out(plain.world, 0)[O.TURN]));
        expect(out(world, 0)[O.SPRINT]).toBe(1);
    });

    it('seeks food as the fleer does when nothing threatens', () => {
        const { world, run } = inertial(0.25);
        hit(world, 0, 1, CH.food);
        run(world);
        expect(out(world, 0)).toEqual([Math.fround(SEEK_THRUST), 1, 0, 0, 1, 0, 0, 0, 1, 0, 0]);
    });
});

describe('combat controllers', () => {
    it('are merged into SCRIPTED_CONTROLLERS', () => {
        for (const name of Object.keys(COMBAT_CONTROLLERS)) {
            expect(SCRIPTED_CONTROLLERS[/** @type {keyof typeof SCRIPTED_CONTROLLERS} */ (name)], name).toBeDefined();
        }
        expect(Object.isFrozen(COMBAT_CONTROLLERS)).toBe(true);
    });

    it('hunter turns to prey, thrusts, sprints and bites, and calls a hunt once on first sight', () => {
        const { world, run } = setup('hunter');
        hit(world, 0, 3, CH.prey);
        hit(world, 1, RAYS - 2, CH.prey);
        run(world);
        expect(out(world, 0)).toEqual([1, 1, 1, 0, 1, 0, 0, 1, 1, 0, 0]);
        expect(out(world, 1)).toEqual([1, -1, 1, 0, 1, 0, 0, 1, 1, 0, 0]);
        run(world);
        expect(out(world, 0)[O.HUNT]).toBe(0);
        expect(out(world, 0)[O.BITE]).toBe(1);
        expect(out(world, 2)).toEqual([Math.fround(SEEK_THRUST), 0, 0, 0, 0, 0, 0, 0, 1, 0, 0]);
    });

    it('hunter calls again after it loses sight and sees prey again', () => {
        const { world, run } = setup('hunter');
        hit(world, 0, 3, CH.prey);
        run(world);
        world.inputs.fill(0);
        run(world);
        hit(world, 0, 3, CH.prey);
        run(world);
        expect(out(world, 0)[O.HUNT]).toBe(1);
    });

    it('hunter follows the stronger attack antenna when it sees no prey, without sprinting or biting', () => {
        const { world, run } = setup('hunter');
        body(world, 0, BODY.attackLeft, 0.6);
        body(world, 0, BODY.attackRight, 0.2);
        body(world, 1, BODY.attackLeft, 0.1);
        body(world, 1, BODY.attackRight, 0.5);
        run(world);
        expect(out(world, 0)).toEqual([1, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0]);
        expect(out(world, 1)).toEqual([1, -1, 0, 0, 0, 0, 0, 0, 1, 0, 0]);
    });

    it('fleer turns away from a threat and sprints, and raises one alarm on first sight', () => {
        const { world, run } = setup('fleer');
        hit(world, 0, 3, CH.threat);
        hit(world, 1, RAYS - 3, CH.threat);
        hit(world, 2, 0, CH.threat);
        run(world);
        expect(out(world, 0)).toEqual([1, -1, 1, 0, 0, 1, 0, 0, 1, 0, 0]);
        expect(out(world, 1)).toEqual([1, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0]);
        expect(out(world, 2)).toEqual([1, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0]);
        run(world);
        expect(out(world, 0)[O.ALARM]).toBe(0);
        expect(out(world, 0)[O.SPRINT]).toBe(1);
    });

    it('fleer turns away from the stronger attack antenna, and seeks food when nothing threatens', () => {
        const { world, run } = setup('fleer');
        body(world, 0, BODY.attackLeft, 0.6);
        hit(world, 1, 1, CH.food);
        run(world);
        expect(out(world, 0)).toEqual([1, -1, 0, 0, 0, 0, 0, 0, 1, 0, 0]);
        expect(out(world, 1)).toEqual([Math.fround(SEEK_THRUST), 1, 0, 0, 1, 0, 0, 0, 1, 0, 0]);
    });

    it('fleer releases smoke while its bite-timer input shows a bite, and not otherwise', () => {
        const { world, run } = setup('fleer');
        body(world, 0, BODY.bitten, 0.9);
        run(world);
        expect(out(world, 0)[O.SMOKE]).toBe(1);
        expect(out(world, 1)[O.SMOKE]).toBe(0);
    });

    it('alarmOnSight raises the alarm on every tick a threat ray fires, flees like the fleer, and is silent otherwise', () => {
        const { world, run } = setup('alarmOnSight');
        hit(world, 0, 3, CH.threat);
        hit(world, 1, 1, CH.food);
        body(world, 2, BODY.bitten, 0.9);
        run(world);
        expect(out(world, 0)).toEqual([1, -1, 1, 0, 0, 1, 0, 0, 1, 0, 0]);
        expect(out(world, 0)[O.ALARM]).toBe(1);
        run(world);
        expect(out(world, 0)[O.ALARM]).toBe(1);
        expect(out(world, 1)[O.ALARM]).toBe(0);
        expect(out(world, 2)[O.ALARM]).toBe(0);
        expect(out(world, 2)[O.SMOKE]).toBe(0);
    });

    it('the spammers seek food and hold one call output at 1', () => {
        for (const [name, output] of [
            ['alarmSpammer', O.ALARM],
            ['smokeSpammer', O.SMOKE],
        ]) {
            const { world, run } = setup(/** @type {any} */ (name));
            hit(world, 0, 1, CH.food);
            world.outputs.fill(0.7);
            run(world);
            const expected = [Math.fround(SEEK_THRUST), 1, 0, 0, 1, 0, 0, 0, 1, 0, 0];
            expected[/** @type {number} */ (output)] = 1;
            expect(out(world, 0), String(name)).toEqual(expected);
        }
    });
});
