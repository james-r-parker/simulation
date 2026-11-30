import { describe, expect, it } from 'vitest';
import { CH_PREY, RAY_CHANNELS } from '../../js/sim/brain-layout.js';
import { BURN_IN_TICKS } from '../../js/evo/burn-in.js';
import {
    createSearchScene,
    COARSE_BIN,
    FINE_TO,
    histogramQuantile,
    LONG_STRETCH,
    PATH_BIN,
    searchDetector,
    searchMetrics,
    tickSearch,
    STRETCH,
} from '../../js/evo/scene-search.js';

const RAYS = 3;
const RAW = RAYS * RAY_CHANNELS + 2;
const N = 3;

/** Slots: 0 a hunter (spec 1), 1 a forager (spec 0), 2 a scout (spec 3, in neither group). */
/** @returns {Record<string, any>} the fixture world */
function makeWorld() {
    return {
        tick: BURN_IN_TICKS,
        alive: Uint8Array.of(1, 1, 1),
        spec: Uint8Array.of(1, 0, 3),
        huntBySpec: Uint8Array.of(0, 1, 0, 0, 0),
        x: new Float64Array(N),
        y: new Float64Array(N),
        inputs: new Float32Array(N * RAW),
        rayHitSlot: new Int32Array(N * RAYS).fill(-1),
        layout: { rawInputCount: RAW },
        size: new Float64Array(N).fill(5),
        genomeId: Uint32Array.of(1, 2, 3),
        parentA: new Uint32Array(N),
        parentB: new Uint32Array(N),
        lanes: { huntSizeRatio: new Float64Array(N).fill(1.2), visionRange: new Float64Array(N).fill(1000) },
        patchX: new Float64Array(0),
        patchY: new Float64Array(0),
        patchAlive: new Uint8Array(0),
        config: {
            rayCount: RAYS,
            foodPatchRadius: 100,
            specialisations: { forager: { index: 0, canHunt: false }, predator: { index: 1, canHunt: true } },
        },
    };
}

/** Sets or clears a prey hit on a ray of a slot. */
function setPrey(
    /** @type {Record<string, any>} */ world,
    /** @type {number} */ slot,
    /** @type {number} */ ray,
    on = true,
) {
    world.inputs[slot * RAW + ray * RAY_CHANNELS + CH_PREY] = on ? 0.5 : 0;
}

/** Advances one tick: moves slots by their velocities, then reads. */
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

const METRICS = (/** @type {Record<string, any>} */ scene) => /** @type {Record<string, any>} */ (searchMetrics(scene));

describe('scene-search: the prey view', () => {
    it('reads the share of hunter ticks with prey on any ray, and no other group', () => {
        const world = makeWorld();
        const scene = createSearchScene({ maxAgents: N });
        step(scene, world); // starts the slots, reads nothing
        setPrey(world, 1, 0); // a forager's prey hit is not counted
        for (let t = 0; t < 10; t++) {
            setPrey(world, 0, 2, t % 5 < 2);
            step(scene, world);
        }
        expect(scene.hunterTicks).toBe(10);
        expect(METRICS(scene)['eval.hunter_prey_view_share'].value).toBeCloseTo(0.4, 12);
    });

    it('weights each blind tick by its stretch: stretches of 1, 1, 1 and 97 ticks read p50 97 where counting stretches reads 1', () => {
        const world = makeWorld();
        const scene = createSearchScene({ maxAgents: N });
        step(scene, world);
        // the run before the first sighting counts (here 1); sightings are single ticks between the blind stretches
        for (const blind of [1, 1, 1, 97]) {
            for (let t = 0; t < blind; t++) {
                setPrey(world, 0, 1, false);
                step(scene, world);
            }
            setPrey(world, 0, 1, true);
            step(scene, world);
        }
        const m = METRICS(scene);
        expect(m['eval.hunter_blind_stretch_p50'].value).toBe(97.5);
        expect(m['eval.hunter_blind_stretch_p90'].value).toBe(97.5);
        // 97 of 100 blind ticks, over 104 hunter ticks, none in a stretch of 100 or more
        expect(m['eval.hunter_blind_long_share'].value).toBe(0);
    });

    it('reads the share of hunter ticks inside a stretch of 100 ticks or more, from a naive reference', () => {
        const world = makeWorld();
        const scene = createSearchScene({ maxAgents: N });
        step(scene, world);
        const stretches = [3, 100, 99, 250];
        for (const blind of stretches) {
            for (let t = 0; t < blind; t++) {
                setPrey(world, 0, 1, false);
                step(scene, world);
            }
            setPrey(world, 0, 1, true);
            step(scene, world);
        }
        const total = stretches.reduce((a, b) => a + b, 0) + stretches.length;
        const long = stretches.filter((l) => l >= LONG_STRETCH).reduce((a, b) => a + b, 0);
        expect(METRICS(scene)['eval.hunter_blind_long_share'].value).toBeCloseTo(long / total, 12);
    });

    it('closes a stretch still open at the end of the run, and one open when the hunter dies, rather than dropping it', () => {
        const world = makeWorld();
        const scene = createSearchScene({ maxAgents: N });
        step(scene, world);
        for (let t = 0; t < 150; t++) {
            step(scene, world);
        }
        // open at the end: one stretch of 150
        expect(METRICS(scene)['eval.hunter_blind_stretch_p50'].value).toBe(150.5);
        expect(scene.gap.reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0)).toBe(0);
        searchDetector.onSlotFree?.(scene, 0); // the hunter dies: the stretch is filed
        expect(scene.gap[150]).toBe(150);
        expect(METRICS(scene)['eval.hunter_blind_stretch_p50'].value).toBe(150.5);
        expect(METRICS(scene)['eval.hunter_blind_long_share'].value).toBe(1);
    });

    it('reads nothing without a blind hunter tick', () => {
        const world = makeWorld();
        const scene = createSearchScene({ maxAgents: N });
        step(scene, world);
        setPrey(world, 0, 0);
        step(scene, world);
        expect(METRICS(scene)['eval.hunter_blind_stretch_p50']).toMatchObject({ value: null });
    });

    it('reads a 5000 tick stretch within its bin, not at a cap, and stays exact below FINE_TO', () => {
        const world = makeWorld();
        const scene = createSearchScene({ maxAgents: N }, { runTicks: 20000 });
        step(scene, world);
        for (let t = 0; t < 5000; t++) {
            step(scene, world);
        }
        const read = METRICS(scene)['eval.hunter_blind_stretch_p90'].value;
        expect(Math.abs(read - 5000)).toBeLessThanOrEqual(COARSE_BIN / 2);
        expect(scene.gap.length).toBeLessThan(FINE_TO + 20000 / COARSE_BIN + 2);
        const short = createSearchScene({ maxAgents: N });
        const w2 = makeWorld();
        step(short, w2);
        for (let t = 0; t < 999; t++) {
            step(short, w2);
        }
        expect(METRICS(short)['eval.hunter_blind_stretch_p50'].value).toBe(999.5);
    });

    it('clamps a stretch longer than the run it was sized for into the last bin', () => {
        const world = makeWorld();
        const scene = createSearchScene({ maxAgents: N }, { runTicks: 1200 });
        step(scene, world);
        for (let t = 0; t < 3000; t++) {
            step(scene, world);
        }
        expect(METRICS(scene)['eval.hunter_blind_stretch_p50'].value).toBe(
            FINE_TO + (scene.gap.length - 1 - FINE_TO) * COARSE_BIN + COARSE_BIN / 2,
        );
    });
});

describe('scene-search: travel and range', () => {
    it('reads a held-still hunter at travel 0 and range 0, and a straight mover at travel = range = 1000 v', () => {
        const world = makeWorld();
        const scene = createSearchScene({ maxAgents: N });
        step(scene, world);
        for (let t = 0; t < STRETCH; t++) {
            step(scene, world, [0, 2.5, 0]);
        }
        const m = METRICS(scene);
        expect(m['eval.hunter_travel_per_1k'].value).toBe(PATH_BIN / 2);
        expect(m['eval.hunter_range_per_1k'].value).toBe(PATH_BIN / 2);
        expect(m['eval.forager_travel_per_1k'].value).toBe(2500 + PATH_BIN / 2);
        expect(m['eval.forager_range_per_1k'].value).toBe(2500 + PATH_BIN / 2);
    });

    it('reads a circler low on range and high on path, against a naive reference', () => {
        const world = makeWorld();
        const scene = createSearchScene({ maxAgents: N });
        world.x[0] = 500;
        world.y[0] = 500;
        step(scene, world);
        let path = 0;
        let px = world.x[0];
        let py = world.y[0];
        for (let t = 1; t <= STRETCH; t++) {
            world.tick += 1;
            world.x[0] = 500 + 40 * Math.cos(t * 0.1);
            world.y[0] = 500 + 40 * Math.sin(t * 0.1);
            path += Math.hypot(world.x[0] - px, world.y[0] - py);
            px = world.x[0];
            py = world.y[0];
            tickSearch(scene, world);
        }
        const range = Math.hypot(px - 500, py - 500);
        const m = METRICS(scene);
        expect(Math.abs(m['eval.hunter_travel_per_1k'].value - path)).toBeLessThanOrEqual(PATH_BIN / 2);
        expect(Math.abs(m['eval.hunter_range_per_1k'].value - range)).toBeLessThanOrEqual(PATH_BIN / 2);
        expect(m['eval.hunter_range_per_1k'].value).toBeLessThan(m['eval.hunter_travel_per_1k'].value / 5);
    });

    it('files a window only when it is complete, and starts the next from where the last ended', () => {
        const world = makeWorld();
        const scene = createSearchScene({ maxAgents: N });
        step(scene, world);
        for (let t = 0; t < STRETCH - 1; t++) {
            step(scene, world, [1, 0, 0]);
        }
        expect(METRICS(scene)['eval.hunter_travel_per_1k']).toMatchObject({ value: null });
        step(scene, world, [1, 0, 0]);
        expect(METRICS(scene)['eval.hunter_travel_per_1k'].value).toBe(1000 + PATH_BIN / 2);
        for (let t = 0; t < STRETCH; t++) {
            step(scene, world, [0, 0, 0]);
        }
        expect(scene.travel[0].reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0)).toBe(2);
    });
});

describe('scene-search: the lifecycle', () => {
    it('reads nothing before burn-in, and nothing for a dead slot', () => {
        const world = makeWorld();
        const scene = createSearchScene({ maxAgents: N });
        world.tick = BURN_IN_TICKS - 5;
        step(scene, world);
        expect(scene.hunterTicks).toBe(0);
        world.tick = BURN_IN_TICKS;
        world.alive[0] = 0;
        step(scene, world);
        expect(scene.hunterTicks).toBe(0);
    });

    it('drops a part stretch and the sighting state when a slot is freed or changes group', () => {
        const world = makeWorld();
        const scene = createSearchScene({ maxAgents: N });
        step(scene, world);
        setPrey(world, 0, 0);
        step(scene, world, [3, 0, 0]);
        setPrey(world, 0, 0, false);
        step(scene, world);
        searchDetector.onSlotFree?.(scene, 0);
        expect(scene.path[0]).toBe(0);
        expect(scene.group[0]).toBe(0);
        world.x[0] = 900; // the slot's next occupant, far from the last
        step(scene, world);
        setPrey(world, 0, 0);
        step(scene, world);
        expect(scene.path[0]).toBe(0);
        // the one blind tick before the slot was freed was filed then, as a stretch of 1; nothing carries over from the old occupant
        expect(METRICS(scene)['eval.hunter_blind_stretch_p50'].value).toBe(1.5);
        world.spec[0] = 0; // a flip to forager restarts it
        step(scene, world);
        expect(scene.group[0]).toBe(2);
        expect(scene.count[0]).toBe(0);
    });

    it('reads null for every metric on an empty scene', () => {
        const scene = createSearchScene({ maxAgents: N });
        for (const entry of Object.values(METRICS(scene))) {
            expect(entry.value).toBeNull();
        }
    });
});

describe('scene-search: the histogram quantile', () => {
    it('is within half a bin of the sorted quantile on a deterministic sequence', () => {
        for (const n of [1, 2, 7, 100, 501]) {
            const counts = new Uint32Array(401);
            const values = [];
            let seed = 987;
            for (let i = 0; i < n; i++) {
                seed = (seed * 1103515245 + 12345) % 2147483648;
                const v = (seed / 2147483648) * 200;
                values.push(v);
                counts[Math.floor(v / 0.5)] += 1;
            }
            values.sort((a, b) => a - b);
            for (const q of [0.5, 0.9]) {
                const exact = values[Math.max(1, Math.ceil(n * q)) - 1];
                expect(Math.abs(/** @type {number} */ (histogramQuantile(counts, 0.5, q)) - exact)).toBeLessThanOrEqual(
                    0.25 + 1e-9,
                );
            }
        }
        expect(histogramQuantile(new Uint32Array(4), 1, 0.5)).toBeNull();
    });
});
