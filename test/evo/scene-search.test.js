import { describe, expect, it } from 'vitest';
import { CH_PREY, RAY_CHANNELS } from '../../js/sim/brain-layout.js';
import { BURN_IN_TICKS } from '../../js/evo/burn-in.js';
import {
    createSearchScene,
    GAP_CAP,
    histogramQuantile,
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
        layout: { rawInputCount: RAW },
        config: { rayCount: RAYS },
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

    it('reads the ticks between two sightings as a gap, and ignores the run before the first and after the last', () => {
        const world = makeWorld();
        const scene = createSearchScene({ maxAgents: N });
        step(scene, world);
        // unseen 4 (ignored), seen 2, unseen 3, seen 1, unseen 1, seen 1, unseen 2 (open, ignored)
        const pattern = [0, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0, 1, 0, 0];
        for (const seen of pattern) {
            setPrey(world, 0, 1, seen === 1);
            step(scene, world);
        }
        // gaps 3, 1: sorted [1, 3]; p50 is the lower middle (1), p90 the largest (3); bins of 1 read at the centre
        expect(METRICS(scene)['eval.hunter_prey_gap_p50'].value).toBe(1.5);
        expect(METRICS(scene)['eval.hunter_prey_gap_p90'].value).toBe(3.5);
    });

    it('reads a gap past the cap as the cap, and nothing without two sightings', () => {
        const world = makeWorld();
        const scene = createSearchScene({ maxAgents: N });
        step(scene, world);
        expect(METRICS(scene)['eval.hunter_prey_gap_p50']).toMatchObject({ value: null });
        setPrey(world, 0, 0);
        step(scene, world);
        setPrey(world, 0, 0, false);
        for (let t = 0; t < GAP_CAP + 5; t++) {
            step(scene, world);
        }
        setPrey(world, 0, 0);
        step(scene, world);
        expect(METRICS(scene)['eval.hunter_prey_gap_p50'].value).toBe(GAP_CAP + 0.5);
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

    it('drops a part window and the sighting state when a slot is freed or changes group', () => {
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
        expect(METRICS(scene)['eval.hunter_prey_gap_p50']).toMatchObject({ value: null });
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
