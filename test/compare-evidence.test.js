import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SCENE_BINDINGS, SCENE_GAPS, WORLD_BINDINGS } from '../js/evo/metric-registry/scene-evidence.js';
import { configHash, createConfig } from '../js/sim/config.js';
import { main } from '../scripts/eval-compare.mjs';
import { formatEvidence } from '../scripts/lib/compare-evidence-format.mjs';
import { buildEvidence } from '../scripts/lib/compare-evidence.mjs';

const SEEDS = Array.from({ length: 16 }, (_, i) => i + 1);
const REFUGE = 'eval.refuge_prey_use_under_threat';
const DODGE = 'eval.herd_dodge_share';
const FED = 'eval.fed_median_lifespan';
const CATCH = 'eval.hunter_catches_per_1k_settled';

/** @returns {Record<string, any>} a report metric of per-seed values */
function metric(/** @type {(number | null)[]} */ values, reason = 'none seen') {
    const live = /** @type {number[]} */ (values.filter((v) => v !== null));
    const mean = live.length === 0 ? null : live.reduce((a, b) => a + b, 0) / live.length;
    return { values, reasons: values.map((v) => (v === null ? reason : null)), mean, sd: 0 };
}

/**
 * @param {Record<string, any>} [over] field overrides
 * @returns {Record<string, any>} a report over 16 seeds
 */
function report(over = {}) {
    const config = { ...createConfig(), ...over.config };
    const metrics = {
        [REFUGE]: metric(SEEDS.map((s) => (s <= 12 ? -0.001 * s : 0.001))),
        [DODGE]: metric(SEEDS.map((s) => 0.8 + s / 1000)),
        [FED]: metric(SEEDS.map((s) => 4000 + s)),
        [CATCH]: metric(SEEDS.map((s) => (s <= 2 ? 0 : 1.2))),
        'eval.hunter_ticks_last_quarter': metric(SEEDS.map((s) => (s <= 2 ? 0 : 500))),
    };
    return {
        version: 1,
        policy: 'live',
        fitnessName: 'v6',
        ticks: 1000,
        seeds: SEEDS,
        sha: 'abc',
        metrics,
        ...over,
        config,
        configHash: configHash(config),
    };
}

/**
 * @param {Record<string, any>} from a report
 * @param {readonly number[]} order the positions to take, in order
 * @returns {Record<string, any>} the same seeds listed in another order
 */
function reordered(from, order) {
    const pick = (/** @type {any[]} */ list) => order.map((i) => list[i]);
    const metrics = Object.fromEntries(
        Object.entries(from.metrics).map(([name, m]) => [
            name,
            { ...m, values: pick(m.values), reasons: pick(m.reasons) },
        ]),
    );
    return { ...from, seeds: pick(from.seeds), metrics };
}

/** @returns {Record<string, any>} the record of a metric */
const recordOf = (/** @type {ReturnType<typeof buildEvidence>} */ evidence, /** @type {string} */ name) =>
    /** @type {Record<string, any>} */ (evidence.records.find((r) => r.metric === name));

describe('buildEvidence, identity and provenance', () => {
    it('is schema 1 with seed identity, rules, horizon and floor setting for each arm', () => {
        const evidence = buildEvidence(report(), report(), {});
        expect(evidence.schema).toBe(1);
        expect(evidence.arms.before).toMatchObject({ ticks: 1000, floorTrigger: 8, seeds: SEEDS });
        expect(evidence.arms.before.rulesHash).toMatch(/^[0-9a-f]{16}$/);
        expect(evidence.pairing).toEqual({ paired: 16, onlyBefore: [], onlyAfter: [] });
        expect(evidence.records.map((r) => r.metric)).toHaveLength(SCENE_BINDINGS.length + WORLD_BINDINGS.length);
    });

    it('pairs shuffled seeds by identity, so the records do not move', () => {
        const order = [...SEEDS.keys()].reverse();
        const straight = buildEvidence(report(), report(), {});
        const shuffled = buildEvidence(report(), reordered(report(), order), {});
        expect(shuffled.records).toEqual(straight.records);
        expect(shuffled.warnings).toContain('seeds are listed in a different order');
    });

    it('lists the seeds an arm lacks, sorted, and reads only the paired ones', () => {
        const after = report({ seeds: [...SEEDS.slice(0, 14), 99, 98] });
        const evidence = buildEvidence(report(), after, {});
        expect(evidence.pairing).toEqual({ paired: 14, onlyBefore: [15, 16], onlyAfter: [98, 99] });
        expect(recordOf(evidence, DODGE).exposure.before.attempted).toBe(14);
    });

    it('warns when rules differ or an arm lacks its floor setting, and does not refuse', () => {
        const after = report({ config: { maxFood: 7 } });
        delete after.config.floorTrigger;
        const { warnings } = buildEvidence(report(), after, {});
        expect(warnings).toContain('rules differ between arms');
        expect(warnings).toContain('after has no floor setting');
    });
});

describe('buildEvidence, warnings', () => {
    it('flags definition drift from a config key and from a metric pooled in one arm only', () => {
        const after = report({ config: { foodEnergy: 99 } });
        after.metrics[DODGE].pooled = SEEDS.map(() => ({ num: 1, den: 2 }));
        const evidence = buildEvidence(report(), after, {});
        expect(recordOf(evidence, FED).warnings.join()).toContain('definition differs: config.foodEnergy');
        expect(recordOf(evidence, DODGE).warnings).toContain('definition differs: pooled in one arm only');
    });

    it('flags a missing partner, a sparse arm and an arm with no readable value', () => {
        const after = report();
        delete after.metrics[DODGE];
        after.metrics[REFUGE] = metric(SEEDS.map((s) => (s <= 2 ? -0.1 : null)));
        after.metrics[FED] = metric(SEEDS.map(() => null));
        const evidence = buildEvidence(report(), after, {});
        expect(recordOf(evidence, DODGE).warnings).toContain('not in the after report');
        expect(recordOf(evidence, REFUGE).warnings).toContain('after is sparse');
        expect(recordOf(evidence, FED).warnings).toContain('after is no readable values');
        expect(recordOf(evidence, FED).estimate.after).toBeNull();
    });

    it('never lets a proxy or an unverified detector carry a claim', () => {
        const evidence = buildEvidence(report(), report(), {});
        expect(recordOf(evidence, DODGE).claim).toEqual({ supports: false, reason: 'proxy alone' });
        const status = () => 'unverified';
        expect(recordOf(buildEvidence(report(), report(), { status }), REFUGE).claim.reason).toBe(
            'unverified detector',
        );
    });

    it('flags a power reference read under other rules, horizon or floor', () => {
        const reference = () => ({ rulesHash: 'other', ticks: 1000, floorTrigger: 8 });
        const stale = recordOf(buildEvidence(report(), report(), { reference }), DODGE).warnings;
        expect(stale.join()).toContain('stale power reference');
        const same = buildEvidence(report(), report(), {}).arms.before;
        const fresh = () => ({ rulesHash: same.rulesHash, ticks: 1000, floorTrigger: 8 });
        const kept = recordOf(buildEvidence(report(), report(), { reference: fresh }), DODGE).warnings;
        expect(kept.join()).not.toContain('stale');
    });

    it('says how many seeds ended without hunters beside the settled catch rate', () => {
        const record = recordOf(buildEvidence(report(), report(), {}), CATCH);
        expect(record.warnings).toContain('2 before seeds ended with no hunters');
        expect(record.companions.find((/** @type {any} */ c) => c.label.includes('exposure'))).toMatchObject({
            unavailable: 'fair-chase.md',
        });
    });
});

describe('formatEvidence', () => {
    it('heads a versioned section and prints a share difference in percentage points', () => {
        const lines = formatEvidence(buildEvidence(report(), report(), {}));
        expect(lines[0]).toBe('Evidence (schema 1)');
        const refuge = lines.find((l) => l.startsWith(REFUGE));
        expect(refuge).toContain('Refuge, contrast');
        expect(refuge).toContain('-0.4625 pp (12 negative, 0 zero, 4 positive; 16/16 seeds)');
        expect(lines.join('\n')).not.toContain('eval.motion_coverage [');
    });

    it('lists the unpaired seeds, a missing arm, an arm with no value and pooled sums', () => {
        const before = report();
        before.metrics[DODGE].pooled = SEEDS.map(() => ({ num: 1, den: 2 }));
        const after = report({ seeds: [...SEEDS.slice(0, 15), 99] });
        delete after.metrics[DODGE];
        after.metrics[FED] = metric(SEEDS.map(() => null));
        const text = formatEvidence(buildEvidence(before, after, {})).join('\n');
        expect(text).toContain('only in before: 16');
        expect(text).toContain('only in after: 99');
        expect(text).toContain('15 / 30 over 15');
        expect(text).toContain('after missing');
        expect(text).toContain('after - (0/15 seeds)');
        expect(text).toContain('bound headlines are in neither report');
    });
});

describe('eval:compare', () => {
    /** @type {string} */
    let dir;
    /** @type {string[]} */
    let files;
    beforeAll(() => {
        dir = mkdtempSync(join(tmpdir(), 'compare-evidence-'));
        files = ['before.json', 'after.json'].map((name) => join(dir, name));
        writeFileSync(files[0], JSON.stringify(report()));
        writeFileSync(files[1], JSON.stringify(report()));
    });
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    /** @returns {{ code: number, out: string, err: string }} a run */
    function run(/** @type {string[]} */ argv, /** @type {Record<string, any>} */ io = {}) {
        /** @type {string[]} */
        const out = [];
        /** @type {string[]} */
        const err = [];
        const sinks = {
            print: (/** @type {string} */ l) => out.push(l),
            error: (/** @type {string} */ l) => err.push(l),
        };
        return { code: main(argv, { ...sinks, ...io }), out: out.join('\n'), err: err.join('\n') };
    }

    it('adds the companion section to text and writes schema 1 beside an unchanged JSON and keep decision', () => {
        expect(run(files).out).toContain('Evidence (schema 1)');
        const path = join(dir, 'evidence.json');
        const plain = run([...files, '--json', '--keep-rule', '--fail-on-worse']);
        const exported = run([...files, '--json', '--keep-rule', '--fail-on-worse', '--evidence-json', path]);
        expect(exported.out).toBe(plain.out);
        expect(exported.code).toBe(plain.code);
        expect(JSON.parse(plain.out)).not.toHaveProperty('schema');
        expect(JSON.parse(readFileSync(path, 'utf8')).schema).toBe(1);
    });

    it('takes --evidence-json only with a path', () => {
        expect(run([...files, '--evidence-json']).code).toBe(2);
        expect(run([...files, '--evidence-json']).err).toContain('--evidence-json needs a file path');
    });

    it('exits 2 with evidence.invalid on a malformed binding', () => {
        const [first, ...rest] = SCENE_BINDINGS;
        const bindings = {
            scenes: [{ ...first, metric: 'eval.nope' }, ...rest],
            gaps: SCENE_GAPS,
            world: WORLD_BINDINGS,
        };
        const result = run(files, { bindings });
        expect(result.code).toBe(2);
        expect(result.err).toContain('evidence.invalid {"report":');
        expect(result.err).toContain('"reason":"unknown metric"');
    });
});
