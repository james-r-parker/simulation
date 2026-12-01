// The second pooled family (metric-noise.md Phase 2, "Pooled rate family"): three old metrics whose per-world value
// tracks how much exposure the world had (an exposure-correlation screen on E279), each beside a twin that carries its
// own numerator and denominator per seed in the report (`report-pooled.js`), read as the ratio of sums with whole seeds
// resampled. The old metrics keep their names, computations and values.

import { entry } from './entry.js';

export const RATES_POOLED = {
    'eval.herd_carcass_meal_share_pooled': entry('scenes-ecology', {
        module: 'js/evo/scene-herd-metrics.js',
        scenes: ['Scavenge'],
        meaning: 'How much of the meat eaten is herd carcass, across all the seeds of a run.',
        counts: "Pooled eval.herd_carcass_meal_share: the sum over seeds of herd carcass energy eaten, over the sum of all meat energy eaten (carcass and hunter bites), after burn-in; the report keeps each seed's two sums, and a seed with no meat eaten adds no exposure.",
        unit: 'share',
        direction: 'watch',
        intended: 'higher',
        nullWhen: ['no meat eaten after burn-in'],
        arithmetic: 'test/evo/scene-herd-metrics.test.js',
        source: 'test/evo/metric-source-rates-pooled.test.js',
    }),
    'eval.gap_crossers_pooled': entry('scenes-ecology', {
        module: 'js/evo/scene-terrain.js',
        scenes: ['Cross or stay'],
        meaning: 'How often lineages cross the wall, across all the seeds of a run.',
        counts: "Pooled eval.gap_crossers: the sum over seeds of wall crossings by lineages with at least MIN_LINEAGE_SAMPLES agent-samples, over the sum of such lineages, after burn-in; the report keeps each seed's two sums, and a seed with no such lineage adds no exposure.",
        unit: 'crossings per lineage',
        direction: 'watch',
        intended: 'higher',
        nullWhen: ['no lineage with MIN_LINEAGE_SAMPLES wall samples after burn-in'],
        arithmetic: 'test/evo/scene-terrain.test.js',
        source: 'test/evo/metric-source-rates-pooled.test.js',
    }),
    'eval.strike_miss_energy_ratio_pooled': entry('world', {
        module: 'js/evo/scene-strike-miss.js',
        meaning: 'Lower means hunters lose less of their income to missed strikes, across all the seeds of a run.',
        counts: "Pooled eval.strike_miss_energy_ratio: the sum over seeds of strike misses priced at strikeMissCost, over the sum of the energy hunting specialisations stored from every income source, whole run; the report keeps each seed's two sums, and a seed with no hunter income adds no exposure.",
        unit: 'ratio',
        direction: 'lower',
        nullWhen: ['no hunter income'],
        arithmetic: 'test/evo/scene-strike-miss.test.js',
        source: 'test/evo/metric-source-rates-pooled.test.js',
    }),
};
