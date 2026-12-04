import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHASE_OUTCOME } from '../js/evo/chase-outcome.js';
import { CH_PREY, RAY_CHANNELS } from '../js/sim/brain-layout.js';
import { DEATH_CAUSE, EVENT, EVENT_STRIDE, EVENT_TYPE } from '../js/sim/events.js';
import { FOOD_KIND } from '../js/sim/carcass.js';
import {
    THRESHOLDS,
    WINDOW,
    createRings,
    formatRows,
    hunterRow,
    recordTick,
    summarize,
    verdictA,
    verdictB,
} from '../scripts/lib/starved-hunters.mjs';
import { createCollector, hookChases, noteChase, observeTick } from '../scripts/lib/starved-hunters-world.mjs';
import { main, parseArgs, runStarvedHunters } from '../scripts/starved-hunters.mjs';

/**
 * A hunter that lived `ticks` ticks.
 * @param {{prey: (t: number) => boolean, carcass: (t: number) => number, chases?: any[], vision?: number, ticks?: number}} life the life
 * @returns {ReturnType<typeof hunterRow>} its row at its starvation
 */
function starved({ prey, carcass, chases = [], vision = 300, ticks = 700 }) {
    const rings = createRings(2);
    for (let t = 0; t < ticks; t++) {
        recordTick(rings, 1, prey(t), carcass(t));
    }
    return hunterRow(rings, 1, { genomeId: 7, tick: ticks, vision, chases });
}

describe('hunterRow', () => {
    it('reads only the last WINDOW ticks of a longer life', () => {
        const row = starved({ prey: (t) => t < 200, carcass: (t) => (t < 200 ? 50 : Infinity) });
        expect(row.ticks).toBe(WINDOW);
        expect(row.preyShare).toBe(0);
        expect(row.carcassPx).toBeNull();
    });

    it('reads a young hunter over its age, and the share of ticks with prey in view', () => {
        const row = starved({ prey: (t) => t % 4 === 0, carcass: () => Infinity, ticks: 100 });
        expect(row.ticks).toBe(100);
        expect(row.preyShare).toBeCloseTo(0.25, 9);
    });

    it('counts the chases opened in the window by how they ended, and drops older ones', () => {
        const chases = [
            { outcome: CHASE_OUTCOME.CAUGHT, openedTick: 100, tick: 130 },
            { outcome: CHASE_OUTCOME.ESCAPED, openedTick: 300, tick: 340 },
            { outcome: CHASE_OUTCOME.GAVE_UP, openedTick: 400, tick: 450 },
            { outcome: CHASE_OUTCOME.GAVE_UP, openedTick: 500, tick: 520 },
        ];
        const row = starved({ prey: () => true, carcass: () => Infinity, chases });
        expect(row.chases).toEqual({ opened: 3, caught: 0, escaped: 1, gaveUp: 2 });
    });

    it('reports the nearest carcass and whether it came inside the hunter vision', () => {
        const far = starved({ prey: () => false, carcass: (t) => (t === 650 ? 400 : 900) });
        expect(far.carcassPx).toBe(400);
        expect(far.carcassSighted).toBe(false);
        const near = starved({ prey: () => false, carcass: (t) => (t === 650 ? 250 : 900) });
        expect(near.carcassSighted).toBe(true);
    });
});

/** @returns {ReturnType<typeof hunterRow>[]} four hunters that starved between encounters, a carcass at 400 px never sighted */
function betweenEncounters() {
    return Array.from({ length: 4 }, (_, i) =>
        starved({
            prey: (t) => t % 20 === 0,
            carcass: () => 400,
            chases: i === 0 ? [chase(CHASE_OUTCOME.ESCAPED, 600)] : [],
        }),
    );
}

/** @param {number} outcome @param {number} openedTick @returns {{outcome: number, openedTick: number, tick: number}} a chase */
const chase = (outcome, openedTick) => ({ outcome, openedTick, tick: openedTick + 40 });

describe('the verdicts, at the thresholds written in fair-chase.md', () => {
    it('A holds and B holds for hunters that starve with prey seldom in view and a carcass at 400 px never sighted', () => {
        const s = summarize(betweenEncounters());
        expect(s.preyShare).toBeCloseTo(0.05, 9);
        expect(s.chasesPerHunter).toBe(0.25);
        expect(verdictA(s).verdict).toBe('holds');
        expect(verdictB(s)).toMatchObject({ verdict: 'holds' });
        expect(s.blindToCarcass).toBe(4);
    });

    it('A is refused and B is refused for hunters that open chases at the world rate and lose them, with no carcass near', () => {
        const rows = Array.from({ length: 4 }, () =>
            starved({
                prey: (t) => t % 2 === 0,
                carcass: () => Infinity,
                chases: [
                    chase(CHASE_OUTCOME.ESCAPED, 300),
                    chase(CHASE_OUTCOME.GAVE_UP, 400),
                    chase(CHASE_OUTCOME.GAVE_UP, 500),
                ],
            }),
        );
        const s = summarize(rows);
        expect(s.chasesPerHunter).toBe(3);
        expect(s.lostShare).toBe(1);
        expect(verdictA(s).verdict).toBe('refused');
        expect(verdictB(s).verdict).toBe('refused');
    });

    it('B is refused when the carcass was in view, and A is neither with prey often in view but few chases', () => {
        const rows = Array.from({ length: 2 }, () => starved({ prey: (t) => t % 2 === 0, carcass: () => 200 }));
        const s = summarize(rows);
        expect(verdictB(s).verdict).toBe('refused');
        expect(verdictA(s).verdict).toBe('neither');
    });

    it('B needs half the hunters: 1 of 3 blind to a carcass is refused, 2 of 3 holds', () => {
        const blind = () => starved({ prey: () => false, carcass: () => 400 });
        const none = () => starved({ prey: () => false, carcass: () => Infinity });
        expect(verdictB(summarize([blind(), none(), none()])).verdict).toBe('refused');
        expect(verdictB(summarize([blind(), blind(), none()])).verdict).toBe('holds');
    });

    it('says no data for a run where no hunter starved, and keeps the thresholds of the doc', () => {
        expect(verdictA(summarize([])).verdict).toBe('no data');
        expect(verdictB(summarize([])).verdict).toBe('no data');
        expect(THRESHOLDS).toMatchObject({ viewShare: 0.3, chases: 2, carcassPx: 600, carcassShare: 0.5 });
    });

    it('prints a line per hunter under a header', () => {
        const lines = formatRows(betweenEncounters());
        expect(lines).toHaveLength(5);
        expect(lines[1]).toContain('400');
    });
});

const RAYS = 2;
const RAW = RAYS * RAY_CHANNELS + 1;

/** @returns {Record<string, any>} a world of two slots: a hunter (slot 0, spec 1) and a forager (slot 1), with one carcass at 400 px */
function makeWorld() {
    return {
        tick: 5,
        config: { rayCount: RAYS },
        layout: { rawInputCount: RAW },
        alive: Uint8Array.of(1, 1),
        spec: Uint8Array.of(1, 0),
        huntBySpec: Uint8Array.of(0, 1),
        x: Float64Array.of(0, 50),
        y: new Float64Array(2),
        inputs: new Float32Array(2 * RAW),
        lanes: { visionRange: Float64Array.of(300, 300) },
        foodAlive: Uint8Array.of(1, 1, 0),
        foodKind: Uint8Array.of(FOOD_KIND.PLANT, FOOD_KIND.MEAT, FOOD_KIND.MEAT),
        foodX: Float32Array.of(10, 400, 0),
        foodY: new Float32Array(3),
        events: { count: 0, data: new Float64Array(EVENT_STRIDE * 4) },
    };
}

/** @param {Record<string, any>} world @param {number} type @param {Record<string, number>} fields pushes an event */
function push(world, type, fields) {
    const o = world.events.count * EVENT_STRIDE;
    world.events.data[o] = type;
    for (const [offset, value] of Object.entries(fields)) {
        world.events.data[o + Number(offset)] = value;
    }
    world.events.count += 1;
}

describe('observeTick on a hand-built world', () => {
    it('reads prey on the rays and the nearest carcass (meat only), and closes a starved hunter at its death', () => {
        const world = makeWorld();
        const c = createCollector({ maxAgents: 2, maxFood: 3 }, { burnIn: 0 });
        world.inputs[CH_PREY] = 1;
        for (let t = 0; t < 3; t++) {
            observeTick(c, world);
        }
        noteChase(c, world, { slot: 0, outcome: CHASE_OUTCOME.GAVE_UP, openedTick: 4 });
        world.events.count = 0;
        push(world, EVENT_TYPE.AGENT_DIED, {
            [EVENT.AGENT_DIED.SLOT]: 0,
            [EVENT.AGENT_DIED.GENOME_ID]: 9,
            [EVENT.AGENT_DIED.CAUSE]: DEATH_CAUSE.STARVED,
            [EVENT.AGENT_DIED.SPEC]: 1,
        });
        observeTick(c, world);
        expect(c.rows).toHaveLength(1);
        expect(c.rows[0]).toMatchObject({ genomeId: 9, ticks: 3, preyShare: 1, carcassPx: 400, carcassSighted: false });
        expect(c.rows[0].chases.gaveUp).toBe(1);
    });

    it('ignores a death that is not a starvation, and a forager that starves', () => {
        const world = makeWorld();
        const c = createCollector({ maxAgents: 2, maxFood: 3 }, { burnIn: 0 });
        observeTick(c, world);
        push(world, EVENT_TYPE.AGENT_DIED, {
            [EVENT.AGENT_DIED.SLOT]: 0,
            [EVENT.AGENT_DIED.CAUSE]: DEATH_CAUSE.EATEN,
            [EVENT.AGENT_DIED.SPEC]: 1,
        });
        push(world, EVENT_TYPE.AGENT_DIED, {
            [EVENT.AGENT_DIED.SLOT]: 1,
            [EVENT.AGENT_DIED.CAUSE]: DEATH_CAUSE.STARVED,
            [EVENT.AGENT_DIED.SPEC]: 0,
        });
        observeTick(c, world);
        expect(c.rows).toHaveLength(0);
    });

    it('starts a newborn slot clean', () => {
        const world = makeWorld();
        const c = createCollector({ maxAgents: 2, maxFood: 3 }, { burnIn: 0 });
        observeTick(c, world);
        observeTick(c, world);
        push(world, EVENT_TYPE.AGENT_BORN, { [EVENT.AGENT_BORN.SLOT]: 0 });
        observeTick(c, world);
        expect(c.rings.count[0]).toBe(1);
    });
});

describe('parseArgs', () => {
    it('reads the seeds, ticks and options', () => {
        expect(parseArgs('--seeds 1,2 --ticks 500 --config c.json --burn-in 0'.split(' '))).toMatchObject({
            seeds: [1, 2],
            ticks: 500,
            config: 'c.json',
            burnIn: 0,
        });
    });

    it('refuses a missing seed or ticks and a bad flag', () => {
        expect(() => parseArgs(['--ticks', '5'])).toThrow('--seeds and --ticks are required');
        expect(() => parseArgs(['--seeds', 'x', '--ticks', '5'])).toThrow('--seeds must be an integer');
        expect(() => parseArgs(['--nope'])).toThrow('unknown argument');
    });
});

describe('runStarvedHunters on a small real world', () => {
    const small = { initialAgents: 20, minAgents: 20, maxAgents: 40 };
    /** @param {object} body @returns {string} a config file */
    const file = (body) => {
        const path = join(mkdtempSync(join(tmpdir(), 'starved-')), 'config.json');
        writeFileSync(path, JSON.stringify(body));
        return path;
    };

    it('runs the seeds headless on the config of an eval report, and prints the summary and both verdicts', () => {
        const lines = /** @type {string[]} */ ([]);
        const argv = ['--seeds', '1,2', '--ticks', '40', '--burn-in', '0', '--config', file({ config: small })];
        const result = runStarvedHunters(argv, (l) => lines.push(l));
        expect(lines.filter((l) => l.startsWith('seed '))).toHaveLength(2);
        expect(lines.some((l) => l.startsWith('summary: '))).toBe(true);
        expect(lines.some((l) => /^A[: ]/.test(l))).toBe(true);
        expect(lines.some((l) => /^B[: ]/.test(l))).toBe(true);
        expect(['holds', 'refused', 'neither', 'no data']).toContain(result.a);
    });

    it('reads a plain config-overrides file, and main returns the exit code', async () => {
        const quiet = runStarvedHunters(['--seeds', '3', '--ticks', '20', '--config', file(small)], () => {});
        expect(quiet.rows).toEqual([]);
        expect(runStarvedHunters(['--seed', '3', '--ticks', '2'], () => {}).rows).toEqual([]);
        expect(await main(['--ticks', '5'])).toBe(1);
    });
});

describe('hookChases', () => {
    it('hands each chase to the collector and on to the detectors the scene already told', () => {
        const told = /** @type {unknown[]} */ ([]);
        const observer = {
            scenes: {
                approach: { onChase: (/** @type {unknown} */ _w, /** @type {unknown} */ record) => told.push(record) },
            },
        };
        const c = createCollector({ maxAgents: 2, maxFood: 3 }, { burnIn: 0 });
        hookChases(observer, c);
        const resolved = { slot: 1, outcome: CHASE_OUTCOME.CAUGHT, openedTick: 3 };
        observer.scenes.approach.onChase({ tick: 9 }, resolved);
        expect(c.chases[1]).toEqual([{ outcome: CHASE_OUTCOME.CAUGHT, openedTick: 3, tick: 9 }]);
        expect(told).toEqual([resolved]);
    });
});

describe('parseArgs aliases', () => {
    it('takes --seed for one seed and --policy by name', () => {
        expect(parseArgs('--seed 4 --ticks 9 --policy live'.split(' '))).toMatchObject({
            seeds: [4],
            policy: 'map-elites-v6',
        });
    });
});
