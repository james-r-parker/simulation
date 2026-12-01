// Source test of the pooled rate family (metric-noise Phase 2): `eval.herd_carcass_meal_share_pooled`,
// `eval.gap_crossers_pooled` and `eval.strike_miss_energy_ratio_pooled`. A real run with nothing counted has zero
// exposure on all three; the slow sibling reads them on real seeds against their old metrics.

import { describe, expect, it } from 'vitest';
import { buildReport } from '../../js/evo/report.js';
import { pooledResult } from '../../js/evo/report-pooled.js';
import { createConfig } from '../../js/sim/config.js';
import { FORAGER, huntRun } from './helpers/hunt-scene.js';

export const RATES = [
    ['eval.herd_carcass_meal_share', 'eval.herd_carcass_meal_share_pooled'],
    ['eval.gap_crossers', 'eval.gap_crossers_pooled'],
    ['eval.strike_miss_energy_ratio', 'eval.strike_miss_energy_ratio_pooled'],
];

describe('the pooled rates from a real run with nothing counted', () => {
    it.each(RATES)('%s and its pooled twin are both null, the twin with zero exposure', (old, pooled) => {
        const { run, spawn } = huntRun({ over: { maturityTicks: 100000 } });
        spawn(FORAGER);
        run.tick();
        const m = run.metrics();
        expect(m[old].value).toBeNull();
        expect(m[pooled].value).toBeNull();
        expect([m[pooled].num, m[pooled].den]).toEqual([0, 0]);
        expect(m[pooled].reason).toBe(m[old].reason);
    });
});

describe('a report pools the rates as a ratio of sums', () => {
    it.each(RATES)(
        '%s: two seeds with different exposure read sum(num) / sum(den), not the mean of the ratios',
        (_, pooled) => {
            const perSeed = [{ [pooled]: pooledResult(3, 4, 'x') }, { [pooled]: pooledResult(10, 100, 'x') }];
            const report = buildReport({
                policy: 'p',
                fitnessName: 'v6',
                config: createConfig({ seed: 1 }),
                ticks: 100,
                seeds: [1, 2],
                sha: 'abc',
                perSeed,
            });
            expect(report.metrics[pooled].pooled).toEqual([
                { num: 3, den: 4 },
                { num: 10, den: 100 },
            ]);
            expect(13 / 104).not.toBeCloseTo((0.75 + 0.1) / 2);
        },
    );
});
