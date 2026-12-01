// The last-seen units (senses-and-motor.md R6 and R7): the cells they write; in a staged world a hunter that loses prey
// off its rays keeps turning toward the side it went, then stops, and prey that lose a hunter keep turning away from it.
import { describe, expect, it } from 'vitest';
import { applyInstinct } from '../../js/evo/instinct.js';
import { LAST_SEEN_HOLD, TURN_SPEND, applyLastSeen, lastSeenCells } from '../../js/evo/instinct-last-seen.js';
import { instinctCells } from '../../js/evo/metrics-instinct.js';
import { randomWeights } from '../../js/evo/mutation.js';
import { stageWorld } from '../../js/evo/pool-discrimination-stage.js';
import { brainLayout } from '../../js/sim/brain-layout.js';
import { createConfig } from '../../js/sim/config.js';
import { createRng } from '../../js/sim/rng.js';
import { step } from '../../js/sim/step.js';

const config = createConfig();
const layout = brainLayout(config);
const FORAGER = 0;
const PREDATOR = 1;

/**
 * @param {number} lastSeen
 * @returns {Float32Array} a zero row with the hunter instinct at weight 1
 */
function hunterRow(lastSeen) {
    const row = new Float32Array(layout.weightCount);
    applyInstinct(row, layout, { weight: 1, canHunt: true, herdWary: config.herdWary, lastSeen });
    return row;
}

/**
 * @param {number} lastSeenThreat
 * @returns {Float32Array} a zero row with the non-hunter instinct at weight 1
 */
function preyRow(lastSeenThreat) {
    const row = new Float32Array(layout.weightCount);
    applyInstinct(row, layout, { weight: 1, canHunt: false, herdWary: config.herdWary, lastSeenThreat });
    return row;
}

/**
 * Stages a forager with a still hunter `side` radians off its nose, 150 px away, for `seen` ticks, then moves the hunter
 * out of vision and runs `blind` ticks.
 * @param {{lastSeenThreat: number, side: number, seen: number, blind: number}} o
 * @returns {{turned: number, lastTurn: number}} the forager's heading change over the blind ticks and its last turn rate
 */
function shake({ lastSeenThreat, side, seen, blind }) {
    const prey = { x: 1500, y: 2000, angle: 0, spec: FORAGER, energy: 800, weights: preyRow(lastSeenThreat) };
    const hunter = {
        x: 1500 + 150 * Math.cos(side),
        y: 2000 + 150 * Math.sin(side),
        angle: 0,
        spec: PREDATOR,
        energy: 800,
        weights: new Float32Array(layout.weightCount),
    };
    const { world, policy } = stageWorld({ foods: [], rocks: [], agents: [prey, hunter], seed: 1, config: {} });
    for (let t = 0; t < seen; t++) {
        step(world, policy);
    }
    world.x[1] = 300;
    world.y[1] = 300;
    const start = world.angle[0];
    for (let t = 0; t < blind; t++) {
        step(world, policy);
    }
    return { turned: world.angle[0] - start, lastTurn: world.turnRate[0] };
}

/**
 * Stages a hunter with prey `side` radians off its nose, 150 px away, for `seen` ticks, then moves the prey out of
 * vision and runs `blind` ticks.
 * @param {{lastSeen: number, side: number, seen: number, blind: number}} o
 * @returns {{turned: number, lastTurn: number}} the heading change over the blind ticks and the turn rate on the last
 */
function lose({ lastSeen, side, seen, blind }) {
    const hunter = { x: 1500, y: 2000, angle: 0, spec: PREDATOR, energy: 800, weights: hunterRow(lastSeen) };
    const prey = {
        x: 1500 + 150 * Math.cos(side),
        y: 2000 + 150 * Math.sin(side),
        angle: 0,
        spec: FORAGER,
        energy: 800,
        weights: new Float32Array(layout.weightCount),
    };
    const { world, policy } = stageWorld({ foods: [], rocks: [], agents: [hunter, prey], seed: 1, config: {} });
    for (let t = 0; t < seen; t++) {
        step(world, policy);
    }
    world.x[1] = 300;
    world.y[1] = 300;
    const start = world.angle[0];
    for (let t = 0; t < blind; t++) {
        step(world, policy);
    }
    return { turned: world.angle[0] - start, lastTurn: world.turnRate[0] };
}

describe('lastSeenCells', () => {
    it('names the last hidden unit: its prey-sine and turn-rate inputs, its self weight and its weight into TURN', () => {
        const c = lastSeenCells(layout);
        expect(c.unit).toBe(layout.hidden - 1);
        for (const i of [c.seen, c.turnRate, c.hold]) {
            expect(i).toBeGreaterThanOrEqual(layout.wIn);
            expect(i).toBeLessThan(layout.bHidden);
        }
        expect(c.steer).toBeGreaterThanOrEqual(layout.wOut);
        expect(c.steer).toBeLessThan(layout.bOut);
        expect(new Set([c.seen, c.turnRate, c.hold, c.steer]).size).toBe(4);
    });
});

describe('applyLastSeen', () => {
    it('at 0 leaves the row bit-identical, for a hunter through applyInstinct too', () => {
        const plain = new Float32Array(layout.weightCount);
        randomWeights(plain, layout, createRng(3), config.leakGeneStart);
        const row = plain.slice();
        applyLastSeen(row, layout, 0);
        expect(row).toEqual(plain);
        const viaInstinct = new Float32Array(layout.weightCount);
        applyInstinct(viaInstinct, layout, { weight: 1, canHunt: true, herdWary: config.herdWary });
        expect(hunterRow(0)).toEqual(viaInstinct);
    });

    it('writes the four cells on a zero row: seen 2a, steer a, the turn spend and the hold fixed', () => {
        const row = new Float32Array(layout.weightCount);
        applyLastSeen(row, layout, 1.5);
        const c = lastSeenCells(layout);
        expect([row[c.seen], row[c.turnRate], row[c.hold], row[c.steer]]).toEqual([
            3,
            Math.fround(TURN_SPEND),
            Math.fround(LAST_SEEN_HOLD),
            1.5,
        ]);
        expect(row.filter((v) => v !== 0).length).toBe(4);
    });

    it('is a hunter term only: a non-hunter row is the same with and without it, and the drift cells include it', () => {
        const off = new Float32Array(layout.weightCount);
        const on = new Float32Array(layout.weightCount);
        applyInstinct(off, layout, { weight: 1, canHunt: false, herdWary: config.herdWary });
        applyInstinct(on, layout, { weight: 1, canHunt: false, herdWary: config.herdWary, lastSeen: 2 });
        expect(on).toEqual(off);
        const cells = instinctCells(layout, { weight: 1, canHunt: true, herdWary: config.herdWary, lastSeen: 1 });
        expect(Array.from(cells.cells)).toContain(lastSeenCells(layout).steer);
    });

    it('scales with instinctWeight', () => {
        const row = new Float32Array(layout.weightCount);
        applyInstinct(row, layout, { weight: 0.5, canHunt: true, herdWary: config.herdWary, lastSeen: 2 });
        expect(row[lastSeenCells(layout).steer]).toBe(1);
    });
});

describe('a hunter that loses prey', () => {
    it('keeps turning toward the side the prey went, on its left and on its right, farther than without the unit', () => {
        for (const side of [0.6, -0.6]) {
            const off = lose({ lastSeen: 0, side, seen: 2, blind: 20 });
            const on = lose({ lastSeen: 1, side, seen: 2, blind: 20 });
            expect(Math.sign(on.turned)).toBe(Math.sign(side));
            expect(Math.abs(on.turned)).toBeGreaterThan(Math.abs(off.turned) + 0.3);
        }
    });

    it('stops turning: the held side is spent by its own turn and fades within a few hundred ticks', () => {
        const late = lose({ lastSeen: 1, side: 0.6, seen: 2, blind: 300 });
        expect(Math.abs(late.lastTurn)).toBeLessThan(0.01);
        expect(Math.abs(late.turned)).toBeLessThan(2 * Math.PI);
    });
});

describe('the last-seen-threat unit', () => {
    it('writes the same unit from the threat sine, steering away and spent by turning away', () => {
        const row = new Float32Array(layout.weightCount);
        applyLastSeen(row, layout, 1.5, 'threat');
        const c = lastSeenCells(layout, 'threat');
        expect(c.seen).not.toBe(lastSeenCells(layout).seen);
        expect([c.turnRate, c.hold, c.steer]).toEqual([
            lastSeenCells(layout).turnRate,
            lastSeenCells(layout).hold,
            lastSeenCells(layout).steer,
        ]);
        expect([row[c.seen], row[c.turnRate], row[c.hold], row[c.steer]]).toEqual([
            3,
            Math.fround(-TURN_SPEND),
            Math.fround(LAST_SEEN_HOLD),
            -1.5,
        ]);
    });

    it('is a non-hunter term only, 0 is bit-identical, and the drift cells include it', () => {
        const plain = new Float32Array(layout.weightCount);
        applyInstinct(plain, layout, { weight: 1, canHunt: false, herdWary: config.herdWary });
        expect(preyRow(0)).toEqual(plain);
        expect(hunterRow(0)).toEqual(
            (() => {
                const row = new Float32Array(layout.weightCount);
                applyInstinct(row, layout, { weight: 1, canHunt: true, herdWary: config.herdWary, lastSeenThreat: 2 });
                return row;
            })(),
        );
        const cells = instinctCells(layout, {
            weight: 1,
            canHunt: false,
            herdWary: config.herdWary,
            lastSeenThreat: 1,
        });
        expect(Array.from(cells.cells)).toContain(lastSeenCells(layout, 'threat').steer);
    });
});

describe('a forager that loses a hunter', () => {
    it('keeps turning away from the side the hunter was on, both sides, farther than without the unit', () => {
        for (const side of [0.6, -0.6]) {
            const off = shake({ lastSeenThreat: 0, side, seen: 2, blind: 20 });
            const on = shake({ lastSeenThreat: 1, side, seen: 2, blind: 20 });
            expect(Math.sign(on.turned)).toBe(-Math.sign(side));
            expect(Math.abs(on.turned)).toBeGreaterThan(Math.abs(off.turned) + 0.3);
        }
    });

    it('stops turning within a few hundred ticks', () => {
        const late = shake({ lastSeenThreat: 1, side: 0.6, seen: 2, blind: 300 });
        expect(Math.abs(late.lastTurn)).toBeLessThan(0.01);
        expect(Math.abs(late.turned)).toBeLessThan(2 * Math.PI);
    });
});

describe('instinctLastSeenThreat', () => {
    it('defaults to 0.5 (adopted, E299; halved, E302) and is bounded 0 to 4', () => {
        expect(config.instinctLastSeenThreat).toBe(0.5);
        expect(createConfig({ instinctLastSeenThreat: 0 }).instinctLastSeenThreat).toBe(0);
        expect(createConfig({ instinctLastSeenThreat: 4 }).instinctLastSeenThreat).toBe(4);
        expect(() => createConfig({ instinctLastSeenThreat: 4.5 })).toThrow(/instinctLastSeenThreat/);
        expect(() => createConfig({ instinctLastSeenThreat: -1 })).toThrow(/instinctLastSeenThreat/);
    });
});

describe('instinctLastSeen', () => {
    it('defaults to 1 (adopted, E296) and is bounded 0 to 4', () => {
        expect(config.instinctLastSeen).toBe(1);
        expect(createConfig({ instinctLastSeen: 0 }).instinctLastSeen).toBe(0);
        expect(createConfig({ instinctLastSeen: 4 }).instinctLastSeen).toBe(4);
        expect(() => createConfig({ instinctLastSeen: 4.5 })).toThrow(/instinctLastSeen/);
        expect(() => createConfig({ instinctLastSeen: -1 })).toThrow(/instinctLastSeen/);
    });
});
