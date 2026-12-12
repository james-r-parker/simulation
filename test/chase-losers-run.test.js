import { describe, expect, it } from 'vitest';
import { hashWorld } from '../js/sim/world-hash.js';
import { collectLosers } from '../scripts/lib/chase-losers-world.mjs';
import { runHooked } from '../scripts/lib/chase-losers-run.mjs';
import { runHeadless } from '../scripts/lib/starved-hunters-world.mjs';

const RUN = { seed: 3, ticks: 120 };

describe('runHooked', () => {
    it('steps the same world as runHeadless, and calls the hooks at the start and on every tick', () => {
        /** @type {Record<string, any>} */
        let plain = {};
        runHeadless(RUN, () => (world) => {
            plain = world;
        });
        let ticks = 0;
        let physics = 0;
        const { world, policy } = runHooked(RUN, () => ({
            onTick: () => void (ticks += 1),
            afterPhysics: () => void (physics += 1),
        }));
        expect(hashWorld(/** @type {any} */ (world))).toBe(hashWorld(/** @type {any} */ (plain)));
        expect([ticks, physics]).toEqual([121, 120]);
        expect(policy.archive).toBeDefined();
    });
});

describe('collectLosers', () => {
    it('returns the empty-jaw lives with the run bounds', () => {
        const { jaw } = collectLosers({ ...RUN, burnIn: 0 });
        expect([jaw.endTick, jaw.juvenileTicks, jaw.burnIn]).toEqual([120, 3000, 0]);
        expect(jaw.lives.length).toBeGreaterThan(0);
        expect(Math.max(...jaw.lives.map((l) => l.blind))).toBeLessThanOrEqual(120);
    });
});
