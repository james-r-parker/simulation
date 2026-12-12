import { describe, expect, it } from 'vitest';
import {
    SCENE_BINDINGS,
    SCENE_GAPS,
    WORLD_BINDINGS,
    bindingFor,
} from '../../../js/evo/metric-registry/scene-evidence.js';
import { invalidLine, validateBindings } from '../../../js/evo/metric-registry/scene-evidence-check.js';
import { METRICS } from '../../../js/evo/metric-registry/index.js';

const all = { scenes: SCENE_BINDINGS, gaps: SCENE_GAPS, world: WORLD_BINDINGS };
/** @returns {string[]} the reasons of a table's problems */
const reasons = (/** @type {Partial<typeof all>} */ over, metrics = METRICS) =>
    validateBindings({ ...all, ...over }, metrics).map((p) => p.reason);
const refuge = /** @type {import('../../../js/evo/metric-registry/scene-evidence.js').Binding} */ (
    bindingFor('Refuge', 'eval.refuge_prey_use_under_threat')
);

describe('validateBindings', () => {
    it('finds the committed tables sound against the registry', () => {
        expect(validateBindings(all, METRICS)).toEqual([]);
    });

    it('rejects a duplicate pair', () => {
        expect(reasons({ scenes: [...SCENE_BINDINGS, refuge] })).toContain('duplicate pair');
    });

    it('rejects unknown scene and metric names', () => {
        expect(reasons({ scenes: [...SCENE_BINDINGS, { ...refuge, scene: 'Nope' }] })).toContain('unknown scene');
        expect(reasons({ scenes: [...SCENE_BINDINGS, { ...refuge, metric: 'eval.nope' }] })).toContain(
            'unknown metric',
        );
        expect(reasons({ gaps: { ...SCENE_GAPS, Nope: SCENE_GAPS['Cross or stay'] } })).toContain('unknown scene');
    });

    it('rejects a metric the registry does not tag with the scene, another unit, a bad type and empty text', () => {
        const swap = (/** @type {object} */ over) =>
            reasons({ scenes: SCENE_BINDINGS.map((b) => (b === refuge ? { ...b, ...over } : b)) });
        expect(swap({ scene: 'Abort' })).toContain('metric not tagged with the scene');
        expect(swap({ unit: 'share' })).toContain('unit differs from the registry');
        expect(swap({ type: 'hunch' })).toContain('unknown type');
        expect(swap({ limitation: '' })).toContain('missing limitation');
        expect(swap({ denominator: '' })).toContain('missing denominator');
    });

    it('fails a headline or a scene left without a binding, and a world metric that is not a world headline', () => {
        const without = SCENE_BINDINGS.filter((b) => b !== refuge);
        expect(reasons({ scenes: without })).toEqual(
            expect.arrayContaining(['headline without a binding', 'scene without a binding or a gap']),
        );
        expect(reasons({ world: WORLD_BINDINGS.slice(1) })).toContain('headline without a binding');
        const stray = { ...WORLD_BINDINGS[0], metric: 'eval.herd_animals', unit: 'animals' };
        expect(reasons({ world: [...WORLD_BINDINGS, stray] })).toContain('not a world headline');
    });
});

describe('invalidLine', () => {
    it('names the report, scene, metric and reason', () => {
        const line = invalidLine({ scene: 'Abort', metric: 'eval.x', reason: 'unknown metric' }, 'r.json');
        expect(line).toBe(
            'evidence.invalid {"report":"r.json","scene":"Abort","metric":"eval.x","reason":"unknown metric"}',
        );
    });
});
