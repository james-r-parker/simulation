import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CH_PREY, RAY_CHANNELS } from '../js/sim/brain-layout.js';
import { DEATH_CAUSE, EVENT, EVENT_STRIDE, EVENT_TYPE } from '../js/sim/events.js';
import { cellOf, createTable } from '../scripts/lib/chase-opening.mjs';
import { createOpeningCollector, observeOpeningTick } from '../scripts/lib/chase-opening-world.mjs';
import { main, runChaseOpening } from '../scripts/chase-opening.mjs';

const RAW = RAY_CHANNELS + 1;
const OPEN = 1;

/** @returns {Record<string, any>} a world of one hunter (slot 0, spec 1) at energy 0.6 of its maximum and a full store */
function makeWorld() {
    return {
        tick: 5,
        config: { rayCount: 1, initialEnergy: 100 },
        layout: { rawInputCount: RAW },
        alive: Uint8Array.of(1),
        spec: Uint8Array.of(1),
        huntBySpec: Uint8Array.of(0, 1),
        maxEnergyBySpec: Float64Array.of(100, 100),
        energy: Float64Array.of(60),
        sprintStore: { level: Float64Array.of(1) },
        inputs: new Float32Array(RAW),
        events: { count: 0, data: new Float64Array(EVENT_STRIDE * 4) },
    };
}

/** @returns {{phase: Uint8Array, openedTick: Float64Array}} an approach scene with the slot idle */
const makeApproach = () => ({ phase: new Uint8Array(1), openedTick: new Float64Array(1).fill(-1) });

/** @param {Record<string, any>} world @param {number} type @param {Record<string, number>} fields pushes an event */
function push(world, type, fields) {
    const o = world.events.count * EVENT_STRIDE;
    world.events.data[o] = type;
    for (const [offset, value] of Object.entries(fields)) {
        world.events.data[o + Number(offset)] = value;
    }
    world.events.count += 1;
}

const collector = (burnIn = 0) => createOpeningCollector({ maxAgents: 1 }, burnIn);
const cell = cellOf(0.6, 1);

describe('observeOpeningTick on a hand-built world', () => {
    it('counts a sighting while idle as a chance, and the tick a chase opens as a chance that opened', () => {
        const world = makeWorld();
        const approach = makeApproach();
        const c = collector();
        world.inputs[CH_PREY] = 1;
        observeOpeningTick(c, world, approach);
        approach.phase[0] = OPEN;
        approach.openedTick[0] = world.tick;
        world.inputs[CH_PREY] = 0;
        world.tick += 1;
        approach.openedTick[0] = world.tick;
        observeOpeningTick(c, world, approach);
        expect([c.world.chances[cell], c.world.openings[cell]]).toEqual([2, 1]);
    });
    it('does not count a tick without prey, one inside a chase, or one before the burn-in', () => {
        const world = makeWorld();
        const approach = makeApproach();
        const c = collector(10);
        world.inputs[CH_PREY] = 1;
        observeOpeningTick(c, world, approach);
        expect(c.world.chances.reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0)).toBe(0);
        const d = collector();
        world.inputs[CH_PREY] = 0;
        observeOpeningTick(d, world, approach);
        approach.phase[0] = OPEN;
        observeOpeningTick(d, world, approach);
        world.inputs[CH_PREY] = 1;
        observeOpeningTick(d, world, approach);
        expect(d.world.chances.reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0)).toBe(0);
    });
    it('reads a world without a store as a full one and a dead slot as no hunter', () => {
        const world = makeWorld();
        delete world.sprintStore;
        world.inputs[CH_PREY] = 1;
        const c = collector();
        observeOpeningTick(c, world, makeApproach());
        expect(c.world.chances[cell]).toBe(1);
        world.alive[0] = 0;
        observeOpeningTick(c, world, makeApproach());
        expect(c.rings.count[0]).toBe(0);
    });
    it('folds a starved hunter into the starved table, and a birth starts the slot clean', () => {
        const world = makeWorld();
        const c = collector();
        world.inputs[CH_PREY] = 1;
        for (let t = 0; t < 3; t++) {
            observeOpeningTick(c, world, makeApproach());
        }
        push(world, EVENT_TYPE.AGENT_DIED, {
            [EVENT.AGENT_DIED.SLOT]: 0,
            [EVENT.AGENT_DIED.CAUSE]: DEATH_CAUSE.STARVED,
            [EVENT.AGENT_DIED.SPEC]: 1,
        });
        observeOpeningTick(c, world, makeApproach());
        expect(c.starved.chances[cell]).toBe(3);
        world.events.count = 0;
        push(world, EVENT_TYPE.AGENT_BORN, { [EVENT.AGENT_BORN.SLOT]: 0 });
        observeOpeningTick(c, world, makeApproach());
        expect(c.rings.count[0]).toBe(1);
    });
    it('does not fold a death by another cause', () => {
        const world = makeWorld();
        const c = collector();
        world.inputs[CH_PREY] = 1;
        observeOpeningTick(c, world, makeApproach());
        push(world, EVENT_TYPE.AGENT_DIED, {
            [EVENT.AGENT_DIED.SLOT]: 0,
            [EVENT.AGENT_DIED.CAUSE]: DEATH_CAUSE.EATEN,
            [EVENT.AGENT_DIED.SPEC]: 1,
        });
        observeOpeningTick(c, world, makeApproach());
        expect(c.starved).toEqual(createTable());
    });
});

describe('runChaseOpening', () => {
    it('runs a short world, prints the verdicts and writes the pooled tables', () => {
        const file = join(mkdtempSync(join(tmpdir(), 'chase-opening-')), 'out.json');
        const lines = /** @type {string[]} */ ([]);
        const out = runChaseOpening(['--seeds', '1', '--ticks', '30', '--burn-in', '0', '--json', file], (l) =>
            lines.push(l),
        );
        expect(out.verdicts).toHaveLength(3);
        expect(lines.some((l) => l.startsWith('pooled over 1 seeds'))).toBe(true);
        expect(JSON.parse(readFileSync(file, 'utf8')).world.chances).toHaveLength(16);
    });
    it('needs no --json, and main returns 1 on a bad command line', async () => {
        const out = runChaseOpening(['--seeds', '1', '--ticks', '5'], () => {});
        expect(out.verdicts).toHaveLength(3);
        expect(await main(['--ticks', '5'])).toBe(1);
    });
});
