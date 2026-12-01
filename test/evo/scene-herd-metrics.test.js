import { describe, expect, it } from 'vitest';
import { herdMetrics } from '../../js/evo/scene-herd-metrics.js';

/** @param {Record<string, any>} [over] scene fields to replace @param {Record<string, any>} [carcassScene] the carcass scene @returns {ReturnType<typeof herdMetrics>} */
function build(over = {}, carcassScene = { eaten: 30, eatenByHunters: 20 }) {
    const scene = {
        trampled: 0,
        deaths: 0,
        episodesClear: 0,
        episodesHit: 0,
        herdGrazed: 0,
        plantEaten: 0,
        unavoidableTramples: 0,
        trampleDeaths: 0,
        elapsedTicks: 10000,
        dungFoodEaten: 20,
        plantFoodEaten: 100,
        herdSeededPatches: 5,
        followHerdedBlobs: Float64Array.of(8, 3),
        followBareBlobs: Float64Array.of(4, 6),
        followHerdedTicks: Uint32Array.of(4, 3),
        followBareTicks: Uint32Array.of(4, 3),
        stampedes: 5,
        animalSamples: 1,
        aliveSamples: 4,
        gapCrossings: 2,
        recolonisations: 1,
        hunterBites: 10,
        carcassEatenBySpec: Float64Array.of(0, 40, 0, 0, 0),
        foodEatenBySpec: Float64Array.of(80, 100, 0, 0, 0),
        ...over,
    };
    const observer = { intent: { hunterSpec: Uint8Array.of(0, 1, 0, 0, 0) } };
    return herdMetrics(scene, carcassScene, observer);
}

describe('herd scene metrics', () => {
    it('reports each carcass share over the matching all-meal denominator', () => {
        const metrics = build();
        expect(metrics['eval.herd_carcass_share.predator']?.value).toBeCloseTo(0.4);
        expect(metrics['eval.herd_carcass_share.forager']?.value).toBe(0);
        expect(metrics['eval.herd_carcass_meal_share']?.value).toBeCloseTo(0.5);
        expect(metrics['eval.carcass_meal_share']?.value).toBeCloseTo(0.875);
        expect(metrics['eval.carcass_hunter_share']?.value).toBeCloseTo(60 / 70);
    });

    it('reports the scout and defender carcass shares as carcass energy over all their meals', () => {
        const metrics = build({
            carcassEatenBySpec: Float64Array.of(0, 40, 0, 15, 0),
            foodEatenBySpec: Float64Array.of(80, 100, 0, 60, 40),
        });
        expect(metrics['eval.herd_carcass_share.scout']?.value).toBeCloseTo(15 / 60, 12);
        expect(metrics['eval.herd_carcass_share.defender']?.value).toBe(0);
        const idle = build({
            carcassEatenBySpec: Float64Array.of(0, 40, 0, 0, 0),
            foodEatenBySpec: Float64Array.of(80, 100, 0, 0, 0),
        })['eval.herd_carcass_share.scout'];
        expect(idle?.value).toBeNull();
        expect(idle?.reason).toContain('no meals for scout');
    });

    it('returns null with a reason when a specialisation has not eaten', () => {
        const result = build()['eval.herd_carcass_share.reproducer'];
        expect(result?.value).toBeNull();
        expect(result?.reason).toContain('no meals for reproducer');
    });

    it('reports patch-held herd-follow comparisons and ecology rates', () => {
        const metrics = build();
        expect(metrics['eval.herd_follow_share']?.value).toBeCloseTo(1.25);
        expect(metrics['eval.dung_food_share']?.value).toBeCloseTo(0.2);
        expect(metrics['eval.herd_seeded_patches']?.value).toBeCloseTo(0.5);
    });

    it('leaves out a patch whose bare checkpoints saw no blobs from the herd-follow ratio', () => {
        const metrics = build({ followBareBlobs: Float64Array.of(4, 0) });
        expect(metrics['eval.herd_follow_share']?.value).toBeCloseTo(2);
        const none = build({ followBareBlobs: Float64Array.of(0, 0) })['eval.herd_follow_share'];
        expect(none?.value).toBeNull();
        expect(none?.reason).toContain('no patch had 3 herded and bare checkpoints');
    });
});

describe('eval.herd_carcass_meal_share_pooled', () => {
    it('carries the herd carcass energy and all meat energy, and reads their ratio like herd_carcass_meal_share', () => {
        const metrics = build();
        const pooled = /** @type {any} */ (metrics['eval.herd_carcass_meal_share_pooled']);
        expect(pooled.value).toBe(metrics['eval.herd_carcass_meal_share']?.value);
        expect(pooled.den).toBeGreaterThan(0);
        expect(pooled.num / pooled.den).toBeCloseTo(/** @type {number} */ (pooled.value), 12);
    });
});

describe('eval.carcass_hunter_share_pooled', () => {
    it('carries the hunters carcass energy and all carcass energy, and reads their ratio like carcass_hunter_share', () => {
        const metrics = build();
        expect(metrics['eval.carcass_hunter_share_pooled']).toEqual({ value: 60 / 70, num: 60, den: 70 });
        expect(metrics['eval.carcass_hunter_share_pooled']?.value).toBe(metrics['eval.carcass_hunter_share']?.value);
    });

    it('is zero exposure, with the old reason, when no carcass was eaten', () => {
        const none = build({ carcassEatenBySpec: new Float64Array(5) }, { eaten: 0, eatenByHunters: 0 });
        expect(none['eval.carcass_hunter_share_pooled']).toEqual({
            value: null,
            reason: 'no carcass eaten after burn-in',
            num: 0,
            den: 0,
        });
    });
});
