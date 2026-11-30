import { describe, expect, it } from 'vitest';
import { createConfig } from '../../js/sim/config.js';
import { actAll } from '../../js/sim/physics.js';
import { allocateWorld } from '../../js/sim/world.js';
import { SIMPLE_WORLD } from '../helpers/simple-world.js';
import { writeLaneBases } from '../../js/sim/lane-state.js';

const SMALL = {
    maxAgents: 8,
    initialAgents: 0,
    minAgents: 0,
    rayCount: 4,
    brainHidden: 3,
    maxFood: 8,
    initialFood: 0,
    fertileZoneMax: 3,
    worldWidth: 1000,
    worldHeight: 1000,
};

/** @param {Record<string, number>} [extra] @returns {any} a world with one agent at slot 0 */
function setup(extra = {}) {
    const w = allocateWorld(createConfig({ ...SIMPLE_WORLD, ...SMALL, ...extra }));
    w.alive[0] = 1;
    w.population = 1;
    w.size[0] = 25;
    w.energy[0] = 100;
    w.temperature[0] = w.config.temperatureStart;
    writeLaneBases(w, 0);
    return w;
}

describe('angular inertia (turnInertia)', () => {
    it('defaults to 0.25 (adopted at chase-physics T7); 0 is the snap heading', () => {
        expect(setup().config.turnInertia).toBe(0.25);
    });

    it('is the snap heading at 0', () => {
        const w = setup({ turnInertia: 0 });
        w.outputs.set([0, 1, 0, 0, 0], 0);
        actAll(w);
        expect(w.turnRate[0]).toBeCloseTo(w.config.maxTurn, 6);
    });

    it('blends the turn rate toward its target, lagging by (1 - turnInertia) each tick', () => {
        const w = setup({ turnInertia: 0.5 });
        w.outputs.set([0, 1, 0, 0, 0], 0);
        const target = w.config.maxTurn;
        actAll(w);
        expect(w.turnRate[0]).toBeCloseTo(0.5 * target, 6);
        actAll(w);
        expect(w.turnRate[0]).toBeCloseTo(0.75 * target, 6);
    });

    it('keeps turning after the brain lets go, and a reversal passes through zero', () => {
        const w = setup({ turnInertia: 0.5 });
        w.turnRate[0] = w.config.maxTurn;
        w.outputs.set([0, -1, 0, 0, 0], 0);
        actAll(w);
        expect(w.turnRate[0]).toBeCloseTo(0, 6);
        actAll(w);
        expect(w.turnRate[0]).toBeLessThan(0);
    });

    it('refuses a turnInertia of 1 or more or below 0', () => {
        expect(() => createConfig({ turnInertia: 1 })).toThrow();
        expect(() => createConfig({ turnInertia: -0.1 })).toThrow();
    });
});
