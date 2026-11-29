import { describe, expect, it } from 'vitest';
import { OUTPUT_COUNT } from '../../js/sim/brain-layout.js';
import { createConfig } from '../../js/sim/config.js';
import { actAll, thrustOf } from '../../js/sim/physics.js';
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

/** @param {any} w @param {number[]} out the slot 0 outputs */
function setOut(w, out) {
    w.outputs.set(out, 0);
    expect(OUTPUT_COUNT).toBeGreaterThan(out.length - 1);
}

describe('kinematics keys at their neutral defaults', () => {
    it('are off: turnInertia 0, speedTurnDrag 0, reverseThrustShare 1', () => {
        const { config } = setup();
        expect([config.turnInertia, config.speedTurnDrag, config.reverseThrustShare]).toEqual([0, 0, 1]);
    });

    it('leave the snap heading and the full reverse thrust as they were', () => {
        const w = setup();
        w.vx[0] = 6;
        setOut(w, [-1, 1, 0, 0, 0]);
        actAll(w);
        expect(w.turnRate[0]).toBeCloseTo(w.config.maxTurn, 6);
        expect(thrustOf(w, 0)).toBeCloseTo(-w.config.maxThrust, 6);
    });
});

describe('angular inertia (turnInertia)', () => {
    it('blends the turn rate toward its target, lagging by (1 - turnInertia) each tick', () => {
        const w = setup({ turnInertia: 0.5 });
        setOut(w, [0, 1, 0, 0, 0]);
        const target = w.config.maxTurn;
        actAll(w);
        expect(w.turnRate[0]).toBeCloseTo(0.5 * target, 6);
        actAll(w);
        expect(w.turnRate[0]).toBeCloseTo(0.75 * target, 6);
    });

    it('keeps turning after the brain lets go, and a reversal passes through zero', () => {
        const w = setup({ turnInertia: 0.5 });
        w.turnRate[0] = w.config.maxTurn;
        setOut(w, [0, -1, 0, 0, 0]);
        actAll(w);
        expect(w.turnRate[0]).toBeCloseTo(0, 6);
        actAll(w);
        expect(w.turnRate[0]).toBeLessThan(0);
    });
});

describe('speed-coupled turn (speedTurnDrag)', () => {
    it('shrinks the turn by 1 / (1 + drag x speed / maxVelocity)', () => {
        const w = setup({ speedTurnDrag: 1 });
        w.vx[0] = w.config.maxVelocity;
        setOut(w, [0, 1, 0, 0, 0]);
        actAll(w);
        expect(w.turnRate[0]).toBeCloseTo(w.config.maxTurn / 2, 6);
    });

    it('turns tighter at low speed than at full speed', () => {
        const slow = setup({ speedTurnDrag: 1 });
        const fast = setup({ speedTurnDrag: 1 });
        fast.vx[0] = fast.config.maxVelocity;
        for (const w of [slow, fast]) {
            setOut(w, [0, 1, 0, 0, 0]);
            actAll(w);
        }
        expect(slow.turnRate[0]).toBeGreaterThan(fast.turnRate[0]);
        expect(slow.turnRate[0]).toBeCloseTo(slow.config.maxTurn, 6);
    });
});

describe('asymmetric reverse (reverseThrustShare)', () => {
    it('scales a negative THRUST and leaves a positive one alone', () => {
        const w = setup({ reverseThrustShare: 0.4 });
        setOut(w, [-1, 0, 0, 0, 0]);
        expect(thrustOf(w, 0)).toBeCloseTo(-0.4 * w.config.maxThrust, 6);
        setOut(w, [1, 0, 0, 0, 0]);
        expect(thrustOf(w, 0)).toBeCloseTo(w.config.maxThrust, 6);
    });
});

describe('config validation', () => {
    it('refuses a turnInertia of 1 or more, a negative drag and a reverse share outside (0, 1]', () => {
        expect(() => createConfig({ turnInertia: 1 })).toThrow();
        expect(() => createConfig({ speedTurnDrag: -1 })).toThrow();
        expect(() => createConfig({ reverseThrustShare: 0 })).toThrow();
        expect(() => createConfig({ reverseThrustShare: 1.5 })).toThrow();
    });
});
