import { describe, expect, it } from 'vitest';
import { detectorActivity } from '../../../js/evo/metric-registry/scene-activity.js';
import {
    EVIDENCE_TYPES,
    SCENE_BINDINGS,
    SCENE_GAPS,
    WORLD_BINDINGS,
    bindingFor,
    claimSupport,
} from '../../../js/evo/metric-registry/scene-evidence.js';
import { WORLD_HEADLINES } from '../../../js/evo/metric-registry/headlines.js';
import { METRICS } from '../../../js/evo/metric-registry/index.js';
import { PRINCIPLE_SCENES } from '../../../js/evo/metric-registry/scenes.js';
import { pooledEstimate } from '../../../js/evo/report-pooled.js';
import { createConfig } from '../../../js/sim/config.js';

describe('the binding table', () => {
    it('covers every scene, by a binding or a named gap, and never both', () => {
        for (const scene of PRINCIPLE_SCENES) {
            const bound = SCENE_BINDINGS.some((b) => b.scene === scene);
            expect([scene, bound]).toEqual([scene, !Object.hasOwn(SCENE_GAPS, scene)]);
        }
        expect(Object.keys(SCENE_GAPS)).toEqual(["Call, or don't", 'Cross or stay', 'Something unnamed']);
    });

    it('binds every scene headline and all four world headlines', () => {
        for (const [name, entry] of Object.entries(METRICS)) {
            for (const scene of entry.headlineScenes ?? []) {
                expect(bindingFor(scene, name)).toBeDefined();
            }
        }
        expect(WORLD_BINDINGS.map((b) => b.metric)).toEqual([...WORLD_HEADLINES]);
    });

    it('gives every binding a type from the closed set and config keys that exist', () => {
        const config = createConfig();
        for (const b of [...SCENE_BINDINGS, ...WORLD_BINDINGS]) {
            expect(EVIDENCE_TYPES).toContain(b.type);
            for (const key of b.definitionKeys) {
                expect(Object.keys(config)).toContain(key);
            }
        }
    });

    it('names only registry metrics as companions, and an owner for an absent one', () => {
        const lists = [...SCENE_BINDINGS, ...WORLD_BINDINGS, ...Object.values(SCENE_GAPS)];
        for (const companion of lists.flatMap((b) => b.companions)) {
            if (companion.metric === null) {
                expect(companion.owner).toBeTruthy();
            } else {
                expect(Object.keys(METRICS)).toContain(companion.metric);
            }
        }
    });
});

describe('claimSupport', () => {
    it('declines an unverified detector even for an event, and a proxy on its own', () => {
        expect(claimSupport({ type: 'event', status: 'unverified' })).toEqual({
            supports: false,
            reason: 'unverified detector',
        });
        expect(claimSupport({ type: 'proxy', status: 'verified' })).toEqual({ supports: false, reason: 'proxy alone' });
        expect(claimSupport({ type: 'contrast', status: 'verified' })).toEqual({ supports: true, reason: null });
    });
});

describe('counterexamples on synthetic records', () => {
    it('cannot tell a constant population from a collapsing one with the same mean: abundance is a proxy', () => {
        const constant = [40, 40, 40, 40];
        const collapsing = [80, 80, 0, 0];
        const mean = (/** @type {number[]} */ v) => v.reduce((a, b) => a + b, 0) / v.length;
        expect(mean(collapsing)).toBe(mean(constant));
        expect(bindingFor('Boom and bust', 'eval.herd_animals')?.type).toBe('proxy');
    });

    it('pools 99 of 100 with 0 of 1 as 99/101, not the 0.495 mean of the two shares', () => {
        const cells = [
            { num: 99, den: 100 },
            { num: 0, den: 1 },
        ];
        expect(pooledEstimate(cells)).toBeCloseTo(99 / 101, 12);
        expect(detectorActivity(cells.map((c) => c.num / c.den))).toBe('nonzero');
    });
});
