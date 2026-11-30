// The ray's hit slot (senses-and-motor.md R4): each ray records the slot of the agent it hit, -1 for any other hit or none.
import { describe, expect, it } from 'vitest';
import { castRays } from '../../js/sim/ray-march.js';
import { addAgent, addFood, rebuild, senseWorld } from './helpers/sense-world.js';
import { setSpec } from './helpers/body.js';

/**
 * @param {ReturnType<typeof senseWorld>} w
 * @param {number} slot
 * @returns {number[]} the slot's hit slot per ray
 */
function hits(w, slot) {
    const n = w.config.rayCount;
    return Array.from(w.rayHitSlot.subarray(slot * n, (slot + 1) * n));
}

describe('rayHitSlot', () => {
    it('is -1 on every ray before any cast', () => {
        const w = senseWorld();
        expect(w.rayHitSlot.length).toBe(w.config.maxAgents * w.config.rayCount);
        expect(w.rayHitSlot.every((/** @type {number} */ s) => s === -1)).toBe(true);
    });

    it('holds the slot of the agent ray 0 hits, the nearer of two bodies on its line', () => {
        const w = senseWorld();
        const me = addAgent(w, 500, 500, 20);
        const far = addAgent(w, 700, 500, 10);
        const near = addAgent(w, 600, 500, 10);
        setSpec(w, me, 1);
        castRays(w, rebuild(w), me);
        expect(hits(w, me)[0]).toBe(near);
        expect(hits(w, me)).not.toContain(far);
        expect(
            hits(w, me)
                .filter((s) => s !== -1)
                .every((s) => s === near),
        ).toBe(true);
    });

    it('is -1 for a food hit and for a ray that hits nothing, and is cleared on the next cast', () => {
        const w = senseWorld();
        const me = addAgent(w, 500, 500, 20);
        const other = addAgent(w, 600, 500, 10);
        castRays(w, rebuild(w), me);
        expect(hits(w, me)[0]).toBe(other);
        w.alive[other] = 0;
        addFood(w, 600, 500, 20);
        castRays(w, rebuild(w), me);
        expect(hits(w, me).every((s) => s === -1)).toBe(true);
    });
});
