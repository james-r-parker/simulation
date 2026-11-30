import { describe, expect, it } from 'vitest';
import { CH_PREY, OUTPUT_COUNT, OUTPUT_INDEX, RAY_CHANNELS } from '../../js/sim/brain-layout.js';
import { BURN_IN_TICKS } from '../../js/evo/burn-in.js';
import { createSearchScene, LONG_STRETCH, searchMetrics, tickSearch } from '../../js/evo/scene-search.js';
import { BASE_EVERY, MOVE_TICKS, PREY_KINDS, patchDistance, sightedPrey } from '../../js/evo/scene-search-find.js';

const RAYS = 2;
const RAW = RAYS * RAY_CHANNELS + 2;
const N = 3;

/** Slots: 0 a hunter (spec 1), 1 a prey forager (spec 0), 2 a second forager, far away. Patches at (0, 0) and (1000, 0). */
/** @returns {Record<string, any>} the fixture world */
function makeWorld() {
    return {
        tick: BURN_IN_TICKS,
        alive: Uint8Array.of(1, 1, 1),
        spec: Uint8Array.of(1, 0, 0),
        huntBySpec: Uint8Array.of(0, 1, 0, 0, 0),
        x: Float64Array.of(500, 520, 9000),
        y: new Float64Array(N),
        size: Float64Array.of(10, 5, 5),
        genomeId: Uint32Array.of(1, 2, 3),
        parentA: new Uint32Array(N),
        parentB: new Uint32Array(N),
        lanes: { huntSizeRatio: new Float64Array(N).fill(1.2), visionRange: new Float64Array(N).fill(1000) },
        inputs: new Float32Array(N * RAW),
        rayHitSlot: new Int32Array(N * RAYS).fill(-1),
        outputs: new Float32Array(N * OUTPUT_COUNT),
        layout: { rawInputCount: RAW },
        patchX: Float64Array.of(0, 1000),
        patchY: Float64Array.of(0, 0),
        patchAlive: Uint8Array.of(1, 1),
        config: {
            rayCount: RAYS,
            foodPatchRadius: 100,
            specialisations: { forager: { index: 0, canHunt: false }, predator: { index: 1, canHunt: true } },
        },
    };
}

/** Advances one tick, moving each slot by its velocity, then reads. */
function step(
    /** @type {Record<string, any>} */ scene,
    /** @type {Record<string, any>} */ world,
    /** @type {number[]} */ v = [0, 0, 0],
) {
    world.tick += 1;
    for (let s = 0; s < N; s++) {
        world.x[s] += v[s];
    }
    tickSearch(scene, world);
}

/** Runs `blind` blind ticks with the given velocities, then one tick with prey on a ray. */
function findAfter(/** @type {number} */ blind, /** @type {number[]} */ v, world = makeWorld()) {
    const scene = createSearchScene({ maxAgents: N });
    for (let t = 0; t < blind; t++) {
        step(scene, world, v);
    }
    sight(world, 1);
    step(scene, world, v);
    return /** @type {Record<string, any>} */ (searchMetrics(scene));
}

/** Puts `body` on the hunter's ray 0 as prey at proximity 0.5, the way the ray march writes it. */
function sight(/** @type {Record<string, any>} */ world, /** @type {number} */ body) {
    world.inputs[CH_PREY] = 0.5;
    world.rayHitSlot[0] = body;
}

describe('scene-search-find: who moved', () => {
    it('reads share 0 for a still hunter with prey walking in', () => {
        expect(findAfter(LONG_STRETCH + 5, [0, 3, 0])['eval.hunter_find_by_moving_share'].value).toBe(0);
    });

    it('reads share 1 for a hunter walking to still prey', () => {
        expect(findAfter(LONG_STRETCH + 5, [3, 0, 0])['eval.hunter_find_by_moving_share'].value).toBe(1);
    });

    it('reads nothing for a stretch under the long threshold', () => {
        const m = findAfter(LONG_STRETCH - 5, [3, 0, 0]);
        expect(m['eval.hunter_find_by_moving_share'].value).toBeNull();
        expect(m['eval.hunter_find_patch_distance'].value).toBeNull();
    });

    it('reads nothing for who moved when the prey has less than the compared history', () => {
        const world = makeWorld();
        const scene = createSearchScene({ maxAgents: N });
        for (let t = 0; t < LONG_STRETCH + 5; t++) {
            world.alive[1] = t < LONG_STRETCH ? 0 : 1;
            step(scene, world, [3, 0, 0]);
        }
        sight(world, 1);
        step(scene, world, [3, 0, 0]);
        const m = /** @type {Record<string, any>} */ (searchMetrics(scene));
        expect(m['eval.hunter_find_by_moving_share'].value).toBeNull();
        expect(m['eval.hunter_find_prey_in_patch_share'].value).toBe(0);
    });
});

describe('scene-search-find: where', () => {
    it('reads the distance to the nearest patch centre at the ending and at the baseline, and the prey in a patch', () => {
        const world = makeWorld();
        world.x[0] = 700; // 300 px from the patch at 1000
        world.x[1] = 1050; // inside the disc of radius 100 at 1000
        const m = findAfter(LONG_STRETCH + 5, [0, 0, 0], world);
        expect(m['eval.hunter_find_patch_distance'].value).toBe(312.5); // the centre of the 25 px bin holding 300
        expect(m['eval.hunter_find_prey_in_patch_share'].value).toBe(1);
        expect(m['eval.hunter_patch_distance'].value).toBe(312.5);
    });

    it('reads a prey outside every patch as not in one', () => {
        expect(findAfter(LONG_STRETCH + 5, [0, 0, 0])['eval.hunter_find_prey_in_patch_share'].value).toBe(0);
    });

    it('matches a naive reference for the distance to the nearest living patch and skips dead patches', () => {
        const world = makeWorld();
        world.patchX = Float64Array.of(10, 40, 5);
        world.patchY = Float64Array.of(0, 30, 0);
        world.patchAlive = Uint8Array.of(1, 1, 0);
        const naive = Math.min(Math.hypot(13 - 10, 4), Math.hypot(13 - 40, 4 - 30));
        expect(patchDistance(world, 13, 4)).toBeCloseTo(naive, 9);
        world.patchAlive.fill(0);
        expect(patchDistance(world, 13, 4)).toBe(-1);
    });

    it('samples the baseline only on its cadence', () => {
        const world = makeWorld();
        const scene = createSearchScene({ maxAgents: N });
        for (let t = 0; t < 3 * BASE_EVERY; t++) {
            step(scene, world);
        }
        expect(scene.find.baseDist.reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0)).toBe(3);
    });
});

describe('scene-search-find: the sighted prey', () => {
    it("is the body on the hunter's nearest prey ray, not the nearest body it could bite", () => {
        const world = makeWorld();
        world.x[2] = 505; // nearer than slot 1, but on no ray
        world.inputs[CH_PREY] = 0.3; // ray 0 holds slot 1
        world.rayHitSlot[0] = 1;
        expect(sightedPrey(world, 0)).toBe(1);
        world.inputs[RAY_CHANNELS + CH_PREY] = 0.6; // ray 1 holds slot 2, nearer on its ray
        world.rayHitSlot[1] = 2;
        expect(sightedPrey(world, 0)).toBe(2);
    });

    it('is -1 for a prey ray with no body (a smoke decoy) and for a body that died after the sense pass', () => {
        const world = makeWorld();
        world.inputs[CH_PREY] = 0.5;
        expect(sightedPrey(world, 0)).toBe(-1);
        world.rayHitSlot[0] = 1;
        world.alive[1] = 0;
        expect(sightedPrey(world, 0)).toBe(-1);
    });

    it('ignores a body on a ray that does not read it as prey', () => {
        const world = makeWorld();
        world.rayHitSlot[0] = 1; // a kin or other hit: no CH_PREY proximity
        expect(sightedPrey(world, 0)).toBe(-1);
    });
});

describe('scene-search-find: by prey kind and sprint (R5)', () => {
    it('splits who moved by the prey kind, and reads no other kind', () => {
        const m = findAfter(LONG_STRETCH + 5, [3, 0, 0]);
        expect(m['eval.hunter_find_by_moving_share.forager'].value).toBe(1);
        const others = {
            reproducer: 'eval.hunter_find_by_moving_share.reproducer',
            scout: 'eval.hunter_find_by_moving_share.scout',
            defender: 'eval.hunter_find_by_moving_share.defender',
        };
        for (const [kind, name] of Object.entries(others)) {
            expect(m[name]).toEqual({
                value: null,
                reason: `no such ending had a sighted ${kind} with enough history`,
            });
        }
        const world = makeWorld();
        world.spec[1] = 3; // a scout walking in
        const scout = findAfter(LONG_STRETCH + 5, [0, 3, 0], world);
        expect(scout['eval.hunter_find_by_moving_share.scout'].value).toBe(0);
        expect(scout['eval.hunter_find_by_moving_share.forager'].value).toBeNull();
    });

    it('reads the share of sightings whose prey sprints, from its SPRINT output', () => {
        expect(findAfter(LONG_STRETCH + 5, [0, 3, 0])['eval.hunter_find_prey_sprint_share'].value).toBe(0);
        const world = makeWorld();
        world.outputs[OUTPUT_COUNT + OUTPUT_INDEX.SPRINT] = 0.4;
        expect(findAfter(LONG_STRETCH + 5, [0, 3, 0], world)['eval.hunter_find_prey_sprint_share'].value).toBe(1);
        expect(findAfter(LONG_STRETCH - 5, [0, 3, 0])['eval.hunter_find_prey_sprint_share']).toEqual({
            value: null,
            reason: 'no such ending had a sighted prey',
        });
    });

    it('names every prey kind but the predator', () => {
        expect(PREY_KINDS).toEqual(['forager', 'reproducer', 'scout', 'defender']);
    });
});

describe('scene-search-find: constants', () => {
    it('compares over a window shorter than a long stretch', () => {
        expect(MOVE_TICKS).toBeLessThan(LONG_STRETCH);
    });
});
