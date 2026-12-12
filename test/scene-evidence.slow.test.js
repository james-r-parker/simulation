// The frozen E305 report through the evidence reporting (docs/designs/scene-evidence.md, Reference fixtures): the
// labels read what the design says they must, and no headline estimate moved. Pinned to E305, not the newest baseline.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { detectorActivity, seedCounts } from '../js/evo/metric-registry/scene-activity.js';
import { SCENE_BINDINGS, WORLD_BINDINGS } from '../js/evo/metric-registry/scene-evidence.js';
import { METRICS } from '../js/evo/metric-registry/index.js';
import { pooledEstimate } from '../js/evo/report-pooled.js';
import { rulesHash } from '../js/sim/config.js';
import { buildEvidence } from '../scripts/lib/compare-evidence.mjs';
import { reading, renderScorecard } from '../scripts/scene-scorecard.mjs';

const PATH = 'evals/power/defaults-floor-on-E305.json';
const report = JSON.parse(readFileSync(fileURLToPath(new URL(`../${PATH}`, import.meta.url)), 'utf8'));

/** The sixteen headline estimates on E305, at full precision: a change to any is a change of metric, not of report. */
const HEADLINES = {
    'eval.patch_stay_depleted': 0.5924746420598849,
    'eval.herd_dodge_share': 0.9020211795742341,
    'eval.chase_giveup_share': 0.43223476641173625,
    'eval.pack_kills_per_eaten_death': 0.08606349709258974,
    'eval.refuge_prey_use_under_threat': -0.002441970448408,
    'eval.carcass_hunter_share_pooled': 0.8762667541194795,
    'eval.condition_gait_shift': 0.11072986552008977,
    'eval.migration_index': 0.05265852917022414,
    'eval.offspring_per_life': 1.4760161707030566,
    'eval.motion_coverage': 0.22101562499999997,
    'eval.herd_animals': 42.5902138157895,
    'eval.herd_grazed_share': 0.46748416277022,
    'eval.food_energy_per_1k': 386.15910947412334,
    'eval.births_per_1k': 0.21121829448277524,
    'eval.fed_median_lifespan': 4016.23046875,
    'eval.hunter_catches_per_1k_settled': 1.3656890518140046,
};

const values = (/** @type {string} */ name) => report.metrics[name].values;

describe('the frozen E305 report', () => {
    it('is the 128-seed floor-on baseline the fixtures were written on', () => {
        expect([report.seeds.length, report.ticks, rulesHash(report.config)]).toEqual([
            128,
            200000,
            '4bd92a46255a3a43',
        ]);
    });

    it('keeps every headline estimate, in the scorecard reading and in the comparison evidence', () => {
        const bound = [...SCENE_BINDINGS, ...WORLD_BINDINGS].map((b) => b.metric);
        expect(bound.sort()).toEqual(Object.keys(HEADLINES).sort());
        const evidence = buildEvidence(report, report, {});
        for (const [name, expected] of Object.entries(HEADLINES)) {
            const { values: perSeed, pooled } = report.metrics[name];
            expect([name, reading(perSeed, pooled).mean]).toEqual([name, expected]);
            const record = evidence.records.find((r) => r.metric === name);
            expect([name, record?.estimate.before]).toEqual([name, expected]);
        }
    });

    it('reads the refuge contrast as a negative association and missing opportunities as unreadable', () => {
        expect(seedCounts(values('eval.refuge_prey_use_under_threat'))).toMatchObject({
            negative: 115,
            positive: 12,
            zero: 1,
        });
        expect(seedCounts(values('eval.alarm_response'))).toMatchObject({ read: 2, attempted: 128 });
        expect(detectorActivity(values('eval.alarm_response'))).toBe('sparse');
        expect(detectorActivity(values('eval.rally_bite_share'))).toBe('no readable values');
    });

    it('keeps a span never read apart from an observed zero, and the gap crossers as counts', () => {
        expect(detectorActivity(values('eval.gene_sd.speed'))).toBe('no readable values');
        expect(seedCounts(values('eval.gene_edge_share'))).toMatchObject({ zero: 128 });
        expect(seedCounts(values('eval.gap_crossers'))).toMatchObject({ positive: 118, zero: 10 });
        expect(METRICS['eval.gap_crossers'].headline).toBeUndefined();
    });

    it('needs 64 seeds for the settled catches and keeps the carcass share a ratio of pooled sums', () => {
        expect(METRICS['eval.hunter_catches_per_1k_settled'].minSeeds).toBe(64);
        const { pooled } = report.metrics['eval.carcass_hunter_share_pooled'];
        expect(pooledEstimate(pooled)).toBe(HEADLINES['eval.carcass_hunter_share_pooled']);
        expect(pooled.filter((/** @type {{ den: number }} */ c) => c.den > 0)).toHaveLength(128);
    });

    it('renders byte-identically twice', () => {
        const first = renderScorecard(METRICS, report, PATH);
        expect(renderScorecard(METRICS, report, PATH)).toBe(first);
        expect(first).toContain('negative (115 negative, 1 zero, 12 positive)');
        expect(first).toContain('-0.2442 pp');
    });
});
