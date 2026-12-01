// Stillness (stillness.md Phase 2): the factor's corners, and a ray that reads a still body at range fainter than a moving
// one, a near still body at its true proximity, and every body unchanged when `stillFaint` is 1.
import { describe, expect, it } from 'vitest';
import { castRays } from '../../js/sim/ray-march.js';
import { stillFactor } from '../../js/sim/still-sight.js';
import { createConfig } from '../../js/sim/config.js';
import { addAgent, rebuild, senseWorld } from './helpers/sense-world.js';

const ON = { stillSpeed: 0.1, stillFaint: 0.5, stillNear: 0.6 };

describe('stillFactor', () => {
    it('is stillFaint at rest beyond stillNear, rising linearly with speed to 1 at stillSpeed', () => {
        expect(stillFactor(0, 0.2, ON)).toBe(0.5);
        expect(stillFactor(0.05, 0.2, ON)).toBeCloseTo(0.75);
        expect(stillFactor(0.1, 0.2, ON)).toBe(1);
        expect(stillFactor(0.5, 0.2, ON)).toBe(1);
    });

    it('is 1 at or inside stillNear, and 1 everywhere when stillFaint is 1', () => {
        expect(stillFactor(0, 0.6, ON)).toBe(1);
        expect(stillFactor(0, 0.9, ON)).toBe(1);
        expect(stillFactor(0, 0.2, { ...ON, stillFaint: 1 })).toBe(1);
    });

    it('defaults to faint (0.5 beyond 0.6, adopted E-ST-3), and its keys are bounded', () => {
        const config = createConfig();
        expect([config.stillSpeed, config.stillFaint, config.stillNear]).toEqual([0.1, 0.5, 0.6]);
        expect(() => createConfig({ stillFaint: 1.5 })).toThrow(/stillFaint/);
        expect(() => createConfig({ stillSpeed: 0 })).toThrow(/stillSpeed/);
        expect(() => createConfig({ stillNear: -0.1 })).toThrow(/stillNear/);
    });
});

/**
 * Casts the rays of an agent at (500, 500) with one other body `distance` px ahead moving at `speed` px a tick.
 * @param {Record<string, number>} over config overrides
 * @param {{distance: number, speed: number}} body where the other is and how fast it moves
 * @returns {{generic: number, channels: number[]}} ray 0's generic proximity and its class channels
 */
function ray0(over, { distance, speed }) {
    const w = senseWorld(over);
    const me = addAgent(w, 500, 500, 20);
    const other = addAgent(w, 500 + distance, 500, 10);
    w.vx[other] = 0;
    w.vy[other] = speed;
    castRays(w, rebuild(w), me);
    const base = me * w.layout.rawInputCount;
    return { generic: w.inputs[base], channels: Array.from(w.inputs.subarray(base + 1, base + 6)) };
}

describe('a still body on a ray', () => {
    it('reads fainter at range than the same body moving, on the generic value and its class channel alike', () => {
        const still = ray0(ON, { distance: 200, speed: 0 });
        const moving = ray0(ON, { distance: 200, speed: 3 });
        expect(moving.generic).toBeLessThan(0.6);
        expect(still.generic).toBeCloseTo(moving.generic * 0.5, 6);
        expect(Math.max(...still.channels)).toBeCloseTo(still.generic, 6);
        expect(Math.max(...moving.channels)).toBeCloseTo(moving.generic, 6);
    });

    it('reads fainter in the default world, whose stillFaint is the adopted 0.5', () => {
        const { stillFaint, stillNear } = createConfig();
        const still = ray0({ stillFaint, stillNear }, { distance: 200, speed: 0 });
        expect(still.generic).toBeCloseTo(ray0({}, { distance: 200, speed: 0 }).generic * stillFaint, 6);
    });

    it('reads at its true proximity when near, and every body reads unchanged with stillFaint 1', () => {
        const near = ray0(ON, { distance: 40, speed: 0 });
        expect(near.generic).toBeGreaterThanOrEqual(0.6);
        expect(near).toEqual(ray0({ ...ON, stillFaint: 1 }, { distance: 40, speed: 0 }));
        expect(ray0({ stillFaint: 1 }, { distance: 200, speed: 3 })).toEqual(ray0({}, { distance: 200, speed: 3 }));
    });
});
