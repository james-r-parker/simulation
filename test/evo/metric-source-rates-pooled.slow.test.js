// The pooled rate family on real seeds (metric-noise Phase 2): on one seed each twin reads exactly its old metric, and
// carries the seed's own numerator and denominator.

import { describe, expect, it } from 'vitest';
import { LIVE_POLICY } from '../../js/evo/policies/index.js';
import { runSeed } from '../../scripts/eval-worker.mjs';
import { scaleTimeout } from '../../scripts/lib/test-timeout.mjs';
import { RATES } from './metric-source-rates-pooled.test.js';

describe('the pooled rates on a real seed', () => {
    it(
        'read the old value, with a positive denominator where the old metric has a value',
        () => {
            const { metrics } = runSeed({ seed: 2, ticks: 12000, policy: LIVE_POLICY, overrides: {} });
            for (const [old, pooled] of RATES) {
                expect(metrics[pooled].value).toBe(metrics[old].value);
                if (metrics[old].value !== null) {
                    expect(metrics[pooled].den).toBeGreaterThan(0);
                    expect(metrics[pooled].num / metrics[pooled].den).toBeCloseTo(metrics[old].value, 12);
                }
            }
            expect(metrics['eval.strike_miss_energy_ratio_pooled'].den).toBeGreaterThan(0);
        },
        scaleTimeout(120_000),
    );
});
