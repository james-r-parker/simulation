// The pooled rate registry entries: complete fields, real module and source tests, and each pooled name beside its old
// one with the old unit, direction, intended direction, module and scenes. Not yet measured: no liveness or power reading
// until the family's 128-seed read (metric-noise T4), so each stays unverified.

import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { METRICS } from '../../../js/evo/metric-registry/index.js';
import { RATES_POOLED } from '../../../js/evo/metric-registry/rates-pooled.js';
import { metricStatus } from '../../../js/evo/metric-registry/status.js';

const ROOT = new URL('../../../', import.meta.url);
// reads: js/evo/scene-herd-metrics.js, js/evo/scene-terrain.js, js/evo/scene-strike-miss.js
// reads: test/evo/metric-source-rates-pooled.test.js, test/evo/scene-herd-metrics.test.js
// reads: test/evo/scene-terrain.test.js, test/evo/scene-strike-miss.test.js
const at = (/** @type {string} */ name) => /** @type {any} */ (METRICS)[name];

describe('rates-pooled registry entries', () => {
    it.each(Object.keys(RATES_POOLED))('%s is complete, names real files and sits beside its old metric', (name) => {
        const e = at(name);
        const old = at(name.replace(/_pooled$/, ''));
        expect(old).toBeDefined();
        expect(existsSync(new URL(e.module, ROOT)), e.module).toBe(true);
        expect([e.family, e.unit, e.direction, e.intended, e.module, e.scenes]).toEqual([
            old.family,
            old.unit,
            old.direction,
            old.intended,
            old.module,
            old.scenes,
        ]);
        expect(e.nullWhen).toEqual(old.nullWhen);
        expect(e.counts).toContain(`Pooled ${name.replace(/_pooled$/, '')}`);
        expect(readFileSync(new URL(e.tests.source, ROOT), 'utf8')).toContain(name.replace(/^eval\./, ''));
        expect(readFileSync(new URL(e.tests.arithmetic, ROOT), 'utf8')).toContain(name.replace(/^eval\./, ''));
    });

    it.each(Object.keys(RATES_POOLED))('%s is measured on E305 with its own power reading', (name) => {
        const e = at(name);
        expect(e.liveness).not.toBeNull();
        expect(e.power).not.toBeNull();
        expect(e.power).not.toEqual(at(name.replace(/_pooled$/, '')).power);
    });

    it('verifies the strike miss twin at 16 seeds on E305, where the old ratio needs 64', () => {
        const pooled = at('eval.strike_miss_energy_ratio_pooled');
        expect([pooled.power.mde16, pooled.power.mde64, pooled.minSeeds]).toEqual([0.2, 0.1, 16]);
        expect(at('eval.strike_miss_energy_ratio').minSeeds).toBe(64);
    });

    it.each(['eval.herd_carcass_meal_share_pooled', 'eval.gap_crossers_pooled'])(
        '%s stays unverified on E305 (the herd carcass share is under the share bar, D9)',
        (name) => {
            expect(metricStatus(at(name))).toBe('unverified');
        },
    );
});
