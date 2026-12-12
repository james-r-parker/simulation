// The family trait diagnostic (docs/designs/body-genes.md, "Phase 8 - Active menu audit"): the checkpoint rows against
// direct reads, the family summaries (singletons, families across specs, equal gene variation at unequal spans, the
// cyclic control) and the guard posture at a threat onset.

import { describe, expect, it } from 'vitest';
import { arenaConfig, stageArena, ARENA_CENTRE } from '../../js/evo/chase-arena.js';
import {
    checkpointRows,
    cohortReport,
    cohortSummaries,
    createPostureTally,
    cyclicFamilies,
    notePostures,
    postureOf,
} from '../../js/evo/trait-cohorts.js';
import { TRAITS, traitRatio } from '../../js/sim/body-traits.js';
import { OUTPUT_COUNT, OUTPUT_INDEX } from '../../js/sim/brain-layout.js';
import { step } from '../../js/sim/step.js';
import { applyGenes } from '../../js/sim/traits.js';

/** A forager that varies speed narrowly and a scout that varies it widely; no other spec does. */
const CONFIG = arenaConfig({
    seed: 1,
    maxAgents: 16,
    specialisations: { forager: { genes: { speed: 0.1 } }, scout: { genes: { speed: 0.3 } } },
});
const SPECS = /** @type {Record<string, any>} */ (CONFIG.specialisations);
const SPEED = /** @type {(typeof TRAITS)[number]} */ (TRAITS.find((t) => t.name === 'speed'));
const { x: X, y: Y } = ARENA_CENTRE;

/**
 * Stages bodies `[spec, family, gene]`, each with its speed gene.
 * @param {[string, number, number][]} bodies the bodies
 */
function staged(bodies) {
    const { world } = stageArena(
        CONFIG,
        bodies.map(([spec], i) => ({ spec: SPECS[spec].index, x: X + 200 * i, y: Y, angle: 0 })),
    );
    bodies.forEach(([, family, gene], slot) => {
        world.lineageId[slot] = family;
        world.weights[slot * world.layout.weightCount + world.layout.traitStart + SPEED.index] = gene;
        applyGenes(world, slot);
    });
    return world;
}

const speedOf = (/** @type {ReturnType<typeof cohortSummaries>} */ summaries, /** @type {string} */ spec) =>
    /** @type {ReturnType<typeof cohortSummaries>[number]} */ (
        summaries.find((s) => s.spec === spec && s.trait === 'speed')
    );
const rowsOf = (/** @type {[string, number, number][]} */ bodies) => checkpointRows(staged(bodies), { seed: 7 });

describe('checkpointRows', () => {
    const world = staged([
        ['forager', 3, 1],
        ['defender', 3, 1],
    ]);
    const [forager, defender] = checkpointRows(world, { seed: 7 });

    it('carries the join keys of the lineage reader', () => {
        expect(forager).toMatchObject({ seed: 7, checkpoint: world.tick, basin: 0, spec: 'forager', family: 3 });
        expect(forager.birthSerial).toBe(world.genomeId[0]);
        expect(defender.birthSerial).toBe(world.genomeId[1]);
    });

    it('holds the gene, the ratio it gives and the span for an expressed trait', () => {
        const ratio = traitRatio(SPEED, 1, 0.1);
        expect(forager.traits.speed).toEqual({ gene: 1, expressed: ratio, span: 0.1 });
        expect(world.lanes.maxVelocity[0]).toBeCloseTo(CONFIG.maxVelocity * ratio, 12);
        expect(forager.traits.learn).toEqual({ gene: 0, expressed: 0, span: null });
    });

    it('has no entry for a trait the spec does not express, whatever its gene', () => {
        expect(defender.traits.speed).toBeUndefined();
        expect(Object.keys(defender.traits)).toEqual(['size', 'vision', 'childShare', 'learn']);
    });

    it('skips a dead slot', () => {
        const world2 = staged([['forager', 1, 0]]);
        world2.alive[0] = 0;
        expect(checkpointRows(world2, { seed: 1 })).toEqual([]);
    });
});

describe('cohortSummaries', () => {
    it('leaves singletons out of the spread inside families and counts them', () => {
        const summary = speedOf(
            cohortSummaries(
                rowsOf([
                    ['forager', 1, -1],
                    ['forager', 1, 1],
                    ['forager', 2, 3],
                ]),
            ),
            'forager',
        );
        expect(summary).toMatchObject({ families: 2, bodies: 3, singletons: 1 });
        expect(summary.withinGeneSpread).toBeCloseTo(1, 12);
        expect(summary.familyMedians.map((f) => [f.family, f.bodies, f.gene])).toEqual([
            [1, 2, 0],
            [2, 1, 3],
        ]);
    });

    it('has no spread inside families when every family is one body, and none between with one family', () => {
        const alone = speedOf(cohortSummaries(rowsOf([['forager', 1, 1]])), 'forager');
        expect([alone.withinSpread, alone.withinGeneSpread, alone.betweenVariance]).toEqual([null, null, null]);
    });

    it('splits a family that spans two specs into one group per spec', () => {
        const summaries = cohortSummaries(
            rowsOf([
                ['forager', 5, 1],
                ['scout', 5, -1],
                ['forager', 5, 1],
            ]),
        );
        expect(speedOf(summaries, 'forager')).toMatchObject({ families: 1, bodies: 2 });
        expect(speedOf(summaries, 'scout')).toMatchObject({ families: 1, bodies: 1, singletons: 1 });
    });

    it('reads equal gene variation alike and its expressed spread by the span', () => {
        const summaries = cohortSummaries(
            rowsOf([
                ['forager', 1, -1],
                ['forager', 1, 1],
                ['scout', 2, -1],
                ['scout', 2, 1],
            ]),
        );
        const [narrow, wide] = ['forager', 'scout'].map((spec) => speedOf(summaries, spec));
        expect(wide.withinGeneSpread).toBe(narrow.withinGeneSpread);
        expect(Number(wide.withinSpread) / Number(narrow.withinSpread)).toBeCloseTo(3, 9);
    });

    it('compares the spread between families with the same bodies dealt cyclically by birth serial', () => {
        const rows = rowsOf([
            ['forager', 1, -1],
            ['forager', 1, -1],
            ['forager', 2, 1],
            ['forager', 2, 1],
        ]);
        const summary = speedOf(cohortSummaries(rows), 'forager');
        expect(summary.betweenVariance).toBeGreaterThan(0);
        expect(summary.control).toEqual({ label: 'descriptive', betweenVariance: 0 });
    });

    it('keeps each family its size in the control', () => {
        const body = (/** @type {number} */ family, /** @type {number} */ birthSerial) =>
            /** @type {any} */ ({ family, birthSerial });
        const dealt = cyclicFamilies([[body(1, 1)], [body(2, 2), body(2, 3), body(2, 4)]]);
        expect(dealt.map((f) => f.map((b) => b.birthSerial))).toEqual([[1], [2, 3, 4]]);
    });
});

/**
 * A hunter at the centre, a caller 200 px ahead of it, and defenders at `[dx, dy, kin]` from the hunter.
 * @param {[number, number, boolean][]} defenders the defenders
 * @param {{hunter?: number}} [at] the hunter's distance from its usual place
 */
function encounter(defenders, { hunter = 0 } = {}) {
    const family = /** @type {[number, number]} */ ([900, 901]);
    const at = (
        /** @type {string} */ spec,
        /** @type {number} */ dx,
        /** @type {number} */ dy,
        /** @type {boolean} */ kin,
    ) => ({
        spec: SPECS[spec].index,
        x: X + dx,
        y: Y + dy,
        angle: 0,
        parents: kin ? family : undefined,
    });
    return stageArena(CONFIG, [
        at('predator', hunter, 0, false),
        at('forager', 200, 0, true),
        ...defenders.map(([dx, dy, kin]) => at('defender', dx, dy, kin)),
    ]);
}

const CALLER = 1;

describe('postureOf', () => {
    const read = (/** @type {[number, number, boolean][]} */ defenders, /** @type {{hunter?: number}} */ at = {}) =>
        postureOf(encounter(defenders, at).world, CALLER);

    it('is between on the segment within a body radius, and side off it or past an end', () => {
        expect(read([[100, 10, true]])).toBe('between');
        expect(read([[100, 80, true]])).toBe('side');
        expect(read([[260, 0, true]])).toBe('side');
    });

    it('takes the kin defender closest to the segment, and ignores strangers', () => {
        expect(
            read([
                [100, 90, true],
                [100, 5, true],
            ]),
        ).toBe('between');
        expect(read([[100, 0, false]])).toBe('unavailable');
    });

    it('breaks a tie of distance by the lower genome id', () => {
        // 10 px off the segment's middle (between) against 10 px past its caller end (side)
        const { world } = encounter([
            [100, 10, true],
            [210, 0, true],
        ]);
        expect(postureOf(world, CALLER)).toBe('between');
        [world.genomeId[2], world.genomeId[3]] = [world.genomeId[3], world.genomeId[2]];
        expect(postureOf(world, CALLER)).toBe('side');
    });

    it('marks an encounter with no hunter in sight unavailable, and counts no zero-length segment', () => {
        expect(read([[100, 0, true]], { hunter: -5000 })).toBe('unavailable');
        expect(read([[100, 0, true]], { hunter: 200 })).toBeNull();
    });
});

describe('notePostures and the report', () => {
    it('counts the posture at each alarm the sim raises', () => {
        const { world, policy } = encounter([[100, 0, true]]);
        const tally = createPostureTally();
        step(world, policy, {
            brain(w) {
                w.outputs[CALLER * OUTPUT_COUNT + OUTPUT_INDEX.ALARM] = 1;
            },
        });
        notePostures(tally, world);
        expect(tally).toEqual({ between: 1, side: 0, unavailable: 0 });
    });

    it('counts no posture for a zero-length segment', () => {
        const { world, policy } = encounter([[100, 0, true]]);
        const tally = createPostureTally();
        step(world, policy, {
            brain(w) {
                w.outputs[CALLER * OUTPUT_COUNT + OUTPUT_INDEX.ALARM] = 1;
            },
        });
        [world.x[0], world.y[0]] = [world.x[CALLER], world.y[CALLER]];
        notePostures(tally, world);
        expect(tally).toEqual({ between: 0, side: 0, unavailable: 0 });
    });

    it('writes the schema, the rules hash, the rows, their cohorts and the postures', () => {
        const rows = rowsOf([['forager', 1, 1]]);
        const report = cohortReport({ rulesHash: 'abc', rows, posture: createPostureTally() });
        expect(report).toMatchObject({ schema: 1, rulesHash: 'abc', rows });
        expect(report.cohorts.map((c) => c.trait)).toEqual(['size', 'vision', 'childShare', 'learn', 'speed']);
        expect(report.posture).toEqual({ between: 0, side: 0, unavailable: 0 });
    });
});
