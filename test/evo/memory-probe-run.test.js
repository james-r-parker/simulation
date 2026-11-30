import { describe, expect, it } from 'vitest';
import { BODY_INPUT, EXTRA_INPUTS, brainLayout, OUTPUT_INDEX, TRAIT_INDEX } from '../../js/sim/brain-layout.js';
import { createConfig } from '../../js/sim/config.js';
import { DRILLS } from '../../js/evo/drill-scenarios.js';
import { createRng, fork } from '../../js/sim/rng.js';
import { arenaConfig, playTrial, viewOf } from '../../js/evo/memory-probe-run.js';

/**
 * @param {Record<string, any>} [over] fields of the plan to replace
 * @returns {any} a one-subject plan that stops after five ticks
 */
function plan(over = {}) {
    return {
        stage: {
            foods: [],
            rocks: [],
            agents: [{ role: 'subject', x: 1500, y: 2000, angle: 0, spec: 0, energy: 800 }],
        },
        timing: null,
        scent: false,
        maxTicks: 5,
        done: () => false,
        won: () => true,
        ...over,
    };
}

describe('arenaConfig', () => {
    it('restores the rules a genome depends on over the arena knobs and keeps the overrides', () => {
        const base = createConfig({ rayCount: 24 });
        const arena = arenaConfig({ rayCount: 24 });
        expect(arena).toMatchObject({
            rayCount: 24,
            hebbianRate: base.hebbianRate,
            alarmThreshold: base.alarmThreshold,
            huntCallThreshold: base.huntCallThreshold,
        });
    });
});

describe('viewOf', () => {
    it('is the specialisation range times the vision trait', () => {
        const config = createConfig({});
        const weights = new Float32Array(brainLayout(config).weightCount);
        expect(viewOf({ spec: 0, weights: null }, config)).toBe(300);
        expect(viewOf({ spec: 1, weights }, config)).toBe(400);
        weights[brainLayout(config).traitStart + TRAIT_INDEX.VISION] = 10;
        expect(viewOf({ spec: 0, weights }, config)).toBeGreaterThan(300 * 1.29);
    });
});

describe('playTrial', () => {
    it('gives the subject the genome as its brain, its specialisation and kin parents', () => {
        const config = createConfig({});
        const weights = new Float32Array(brainLayout(config).weightCount).fill(0.01);
        /** @type {any} */
        let seen = null;
        const spec = { name: 'g', id: 5, spec: 1, weights, act: null };
        const p = plan({
            stage: {
                foods: [],
                rocks: [],
                agents: [{ role: 'subject', x: 1500, y: 2000, angle: 0, spec: 0, energy: 800, parents: [9, 0] }],
            },
            done: (/** @type {any} */ w) => {
                seen = w;
                return true;
            },
        });
        playTrial({ plan: p, subject: spec, controlSpec: { name: 'intact' }, seed: 1, config: {} });
        expect(seen.spec[0]).toBe(1);
        expect(seen.parentA[0]).toBe(9);
        expect(Array.from(seen.weights.subarray(0, 4))).toEqual([0.01, 0.01, 0.01, 0.01].map(Math.fround));
    });

    it('runs a reference controller in place of the brain and returns the plan outcome', () => {
        let ticks = 0;
        const subject = {
            name: 'r',
            id: 0,
            spec: null,
            weights: null,
            act: () => {
                ticks += 1;
            },
        };
        const won = playTrial({ plan: plan(), subject, controlSpec: { name: 'intact' }, seed: 1, config: {} });
        expect(won).toBe(true);
        expect(ticks).toBe(5);
    });

    it('stops as soon as the plan is done', () => {
        let ticks = 0;
        const subject = { name: 'r', id: 0, spec: null, weights: null, act: () => (ticks += 1) };
        const p = plan({ done: (/** @type {any} */ w) => w.tick >= 2 });
        playTrial({ plan: p, subject, controlSpec: { name: 'intact' }, seed: 1, config: {} });
        expect(ticks).toBe(2);
    });

    it('keeps a trial unchanged when no hook is passed and calls the hook after each step', () => {
        /** @param {((world: any, slots: any, tick: number) => void) | undefined} onTick */
        function run(onTick) {
            /** @type {any} */
            let final = null;
            const subject = { name: 'r', id: 0, spec: null, weights: null, act: () => {} };
            const staged = plan({
                done: (/** @type {any} */ world) => {
                    if (world.tick === 3) {
                        final = {
                            x: world.x[0],
                            y: world.y[0],
                            energy: world.energy[0],
                            outputs: Array.from(world.outputs),
                        };
                        return true;
                    }
                    return false;
                },
            });
            const won = playTrial({
                plan: staged,
                subject,
                controlSpec: { name: 'intact' },
                seed: 2,
                config: {},
                onTick,
            });
            return { won, final };
        }
        let calls = 0;
        const plain = run(undefined);
        const hooked = run((/** @type {any} */ world, /** @type {any} */ slots, tick) => {
            calls += 1;
            expect(world.tick).toBe(tick + 1);
            expect(slots.subject).toEqual([0]);
        });

        expect(hooked).toEqual(plain);
        expect(calls).toBe(3);
    });

    it.each([
        ['intact', {}, 1],
        ['amnesia', { amnesia: true }, 0],
    ])('with the %s control the controller reads the memory it wrote last tick as %i', (name, extra, expected) => {
        /** @type {number[]} */
        const seen = [];
        const subject = {
            name: 'r',
            id: 0,
            spec: null,
            weights: null,
            act: (/** @type {any} */ w) => {
                seen.push(w.inputs[w.layout.rawInputCount - EXTRA_INPUTS + BODY_INPUT.MEMORY_A]);
                w.outputs[OUTPUT_INDEX.MEMORY_A] = 1;
            },
        };
        const p = plan({ maxTicks: 2 });
        playTrial({ plan: p, subject, controlSpec: { name, ...extra }, seed: 1, config: {} });
        expect(seen).toEqual([0, expected]);
    });
});

describe('playTrial with an opponent', () => {
    const drill = /** @type {any} */ (DRILLS.find((d) => d.name === 'prey-ahead'));
    const hunter = { name: 'h', id: 1, spec: 1, weights: null, act: () => {} };

    /**
     * @param {Record<string, any>} [extra] fields of the trial (the opponent)
     * @returns {any} the world after 30 ticks of the `prey-ahead` plan of seed 3
     */
    function after30(extra = {}) {
        const staged = drill.plan(fork(createRng(3), 'drill:prey-ahead'), 300);
        /** @type {any} */
        let seen = null;
        const done = (/** @type {any} */ w, /** @type {any} */ c) => {
            seen = w;
            return staged.done(w, c);
        };
        const staged30 = { ...staged, maxTicks: 30, done };
        playTrial({ plan: staged30, subject: hunter, controlSpec: { name: 'intact' }, seed: 3, config: {}, ...extra });
        return seen;
    }

    it('leaves a trial without an opponent unchanged: the scripted fleer drives the prey', () => {
        const world = after30();
        expect(world.tick).toBe(30);
        // The prey position the scripted fleer reached on this plan (turnInertia 0.25: the reactive fleer ramps to its turn; 1742.389, 2298.289 at the snap heading).
        expect(world.x[1]).toBeCloseTo(1731.373291015625, 3);
        expect(world.y[1]).toBeCloseTo(2292.0703125, 3);
        const same = after30({ opponent: undefined });
        expect(same.x[1]).toBe(world.x[1]);
    });

    it('gives the prey role the opponent genome as its brain and specialisation, in place of the fleer', () => {
        const config = createConfig({});
        const weights = new Float32Array(brainLayout(config).weightCount).fill(0.02);
        const opponent = { role: 'prey', subject: { name: 'o', id: 9, spec: 0, weights, act: null } };
        const world = after30({ opponent });
        expect(world.spec[1]).toBe(0);
        expect(Array.from(world.weights.subarray(world.layout.weightCount, world.layout.weightCount + 3))).toEqual(
            [0.02, 0.02, 0.02].map(Math.fround),
        );
        expect(world.x[1]).not.toBeCloseTo(1742.38916015625, 1);
    });

    it('lets an opponent reference controller drive the role', () => {
        let driven = 0;
        const opponent = {
            role: 'prey',
            subject: { name: 'r', id: 0, spec: null, weights: null, act: () => driven++ },
        };
        after30({ opponent });
        expect(driven).toBe(30);
    });

    it("drives a role of the plan's own controllers on every agent of that role, and leaves the others to their brains", () => {
        const seen = /** @type {number[]} */ ([]);
        const agents = [
            { role: 'subject', x: 1500, y: 2000, angle: 0, spec: 0, energy: 800 },
            { role: 'stalker', x: 1700, y: 2000, angle: 0, spec: 1, energy: 800 },
            { role: 'stalker', x: 1900, y: 2000, angle: 0, spec: 1, energy: 800 },
            { role: 'bystander', x: 2100, y: 2000, angle: 0, spec: 1, energy: 800 },
        ];
        const controllers = { stalker: (/** @type {any} */ world) => seen.push(world.tick) };
        const trial = plan({ stage: { foods: [], rocks: [], agents }, controllers, maxTicks: 3 });
        playTrial({
            plan: trial,
            subject: { name: 'i', id: 0, spec: 0, weights: null, act: () => {} },
            controlSpec: { name: 'intact' },
            seed: 1,
            config: {},
        });
        expect(seen).toEqual([0, 1, 2]);
    });
});
