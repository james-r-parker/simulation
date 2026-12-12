// The evidence companion of `eval:compare` (docs/designs/scene-evidence.md): per bound headline, what each arm read,
// on which seeds, under which rules, and what stops it carrying a claim. It reads the two reports and the comparison
// rows and changes neither: verdicts and the keep rule are decided elsewhere. Pure: no clock, no files.
import { metricStatus } from '../../js/evo/metric-registry/status.js';
import { METRICS } from '../../js/evo/metric-registry/index.js';
import { withCurrentNames } from '../../js/evo/metric-registry/renames.js';
import { detectorActivity, seedCounts } from '../../js/evo/metric-registry/scene-activity.js';
import { SCENE_BINDINGS, WORLD_BINDINGS, claimSupport } from '../../js/evo/metric-registry/scene-evidence.js';
import { pooledEstimate } from '../../js/evo/report-pooled.js';
import { rulesHash } from '../../js/sim/config.js';

export const EVIDENCE_SCHEMA = 1;

const ARMS = /** @type {const} */ (['before', 'after']);
const HUNTER_TICKS = 'eval.hunter_ticks_last_quarter';

/** @typedef {typeof ARMS[number]} Arm */
/** @typedef {import('../../js/evo/metric-registry/scene-evidence.js').Binding} Binding */
/** @typedef {{ rulesHash: string, ticks: number, floorTrigger: number | null }} Provenance */
/**
 * @typedef {object} Options
 * @property {readonly { metric: string, verdict: string }[]} [rows] the comparison rows
 * @property {(report: string) => Provenance | null} [reference] how a metric's power reference was run
 * @property {(metric: string) => string} [status] a metric's registry status
 */

/** @returns {Provenance & { policy: string, sha: string, seeds: number[] }} an arm's provenance */
function provenance(/** @type {Record<string, any>} */ report) {
    return {
        policy: report.policy,
        sha: report.sha,
        rulesHash: rulesHash(report.config),
        ticks: report.ticks,
        floorTrigger: report.config.floorTrigger ?? null,
        seeds: [...report.seeds],
    };
}

/**
 * @param {Record<string, any>} report a report
 * @param {readonly number[]} ids the seeds to keep, in the order to keep them
 * @returns {Record<string, any>} the report's metrics over those seeds only
 */
function onSeeds(report, ids) {
    const at = new Map(report.seeds.map((/** @type {number} */ seed, /** @type {number} */ i) => [seed, i]));
    const pick = (/** @type {any[]} */ list) => ids.map((id) => list[/** @type {number} */ (at.get(id))]);
    return Object.fromEntries(
        Object.entries(report.metrics).map(([name, m]) => [
            name,
            {
                values: pick(m.values),
                reasons: pick(m.reasons ?? []),
                pooled: m.pooled === undefined ? undefined : pick(m.pooled),
            },
        ]),
    );
}

/** @returns {number | null} the arm's estimate: the ratio of sums for a pooled metric, else the mean of the values */
function estimateOf(/** @type {Record<string, any> | undefined} */ metric) {
    if (metric?.pooled !== undefined) {
        return pooledEstimate(metric.pooled);
    }
    const live = /** @type {number[]} */ ((metric?.values ?? []).filter((/** @type {any} */ v) => v !== null));
    return live.length === 0 ? null : live.reduce((a, b) => a + b, 0) / live.length;
}

/** @returns {Record<string, any> | null} the seeds an arm read, its pooled sums and why the others are null */
function exposureOf(/** @type {Record<string, any> | undefined} */ metric) {
    if (metric === undefined) {
        return null;
    }
    const { attempted, read } = seedCounts(metric.values);
    /** @type {Record<string, number>} */
    const reasons = {};
    metric.values.forEach((/** @type {number | null} */ v, /** @type {number} */ i) => {
        if (v === null) {
            const reason = metric.reasons[i] || 'reason not recorded';
            reasons[reason] = (reasons[reason] ?? 0) + 1;
        }
    });
    const cells = /** @type {{ num: number, den: number }[] | undefined} */ (metric.pooled);
    const pooled = cells && {
        num: cells.reduce((a, c) => a + c.num, 0),
        den: cells.reduce((a, c) => a + c.den, 0),
        seeds: cells.filter((c) => c.den > 0).length,
    };
    return { read, attempted, reasons, ...(pooled ? { pooled } : {}) };
}

/** @returns {string[]} what an arm's values cannot support */
function armWarnings(/** @type {Arm} */ arm, /** @type {Record<string, any> | undefined} */ metric) {
    if (metric === undefined) {
        return [`not in the ${arm} report`];
    }
    const activity = detectorActivity(metric.values);
    return activity === 'sparse' || activity === 'no readable values' ? [`${arm} is ${activity}`] : [];
}

/**
 * @param {Readonly<Binding>} binding a binding
 * @param {{ reports: Record<string, any>[], metrics: (Record<string, any> | undefined)[] }} arms both arms
 * @returns {string[]} what makes the two values count different things
 */
function drift(binding, { reports, metrics }) {
    const keys = binding.definitionKeys.filter((key) => reports[0].config[key] !== reports[1].config[key]);
    const [b, a] = metrics;
    const pooled = b !== undefined && a !== undefined && (b.pooled === undefined) !== (a.pooled === undefined);
    return [
        ...keys.map(
            (key) => `definition differs: config.${key} ${reports[0].config[key]} vs ${reports[1].config[key]}`,
        ),
        ...(pooled ? ['definition differs: pooled in one arm only'] : []),
    ];
}

/**
 * @param {string} metric the metric
 * @param {Record<Arm, Provenance>} arms the arms' provenance
 * @param {Options['reference']} reference how a power reference was run
 * @returns {string[]} a warning when the metric's power was read under other rules, horizon or floor than an arm
 */
function stale(metric, arms, reference) {
    const report = METRICS[/** @type {keyof typeof METRICS} */ (metric)]?.power?.report;
    if (reference === undefined || report === undefined) {
        return [];
    }
    const read = reference(report);
    if (read === null) {
        return [`stale power reference: ${report} is not readable`];
    }
    const off = ARMS.filter((arm) =>
        /** @type {const} */ (['rulesHash', 'ticks', 'floorTrigger']).some((key) => arms[arm][key] !== read[key]),
    );
    return off.length === 0 ? [] : [`stale power reference: ${report} was run unlike ${off.join(' and ')}`];
}

/** @returns {string[]} how many seeds of each arm ended with no hunter, beside a rate per hunter tick */
function hunterless(/** @type {Record<string, any>[]} */ sides) {
    return ARMS.flatMap((arm, i) => {
        const count = (sides[i][HUNTER_TICKS]?.values ?? []).filter((/** @type {any} */ v) => v === 0).length;
        return count === 0 ? [] : [`${count} ${arm} seeds ended with no hunters`];
    });
}

/**
 * @param {Readonly<Binding>} binding a binding
 * @param {Record<string, any>[]} sides each arm's metrics over the paired seeds
 * @returns {Record<string, any>[]} its required readings, `unavailable` with the owning plan when no report holds one
 */
function companionsOf(binding, sides) {
    return binding.companions.map(({ label, metric, owner }) =>
        metric === null
            ? { label, metric, unavailable: owner }
            : { label, metric, before: estimateOf(sides[0][metric]), after: estimateOf(sides[1][metric]) },
    );
}

/**
 * @param {Readonly<Binding>} binding a binding
 * @param {{ reports: Record<string, any>[], sides: Record<string, any>[], arms: Record<Arm, Provenance> }} context the
 *   reports, their metrics over the paired seeds and their provenance
 * @param {Options} options the rows, reference and status lookups
 * @returns {Record<string, any>} the binding's record
 */
function recordOf(binding, { reports, sides, arms }, options) {
    const { metric, type, unit } = binding;
    const entry = METRICS[/** @type {keyof typeof METRICS} */ (metric)];
    const status = options.status?.(metric) ?? metricStatus(entry);
    const metrics = sides.map((side) => side[metric]);
    const claim = claimSupport({ type, status });
    const both = (/** @type {(m: Record<string, any> | undefined) => any} */ read) => ({
        before: read(metrics[0]),
        after: read(metrics[1]),
    });
    const warnings = [
        ...ARMS.flatMap((arm, i) => armWarnings(arm, metrics[i])),
        ...drift(binding, { reports, metrics }),
        ...stale(metric, arms, options.reference),
        ...(metric === 'eval.hunter_catches_per_1k_settled' ? hunterless(sides) : []),
        ...(claim.reason === null ? [] : [claim.reason]),
    ];
    return {
        scene: binding.scene ?? null,
        metric,
        type,
        unit,
        label: `${binding.scope}; ${binding.denominator}`,
        status,
        verdict: options.rows?.find((row) => row.metric === metric)?.verdict ?? 'not compared',
        estimate: both(estimateOf),
        signs: entry.signed === true ? both((m) => (m === undefined ? null : seedCounts(m.values))) : null,
        exposure: both(exposureOf),
        claim,
        companions: companionsOf(binding, sides),
        warnings,
    };
}

/** @returns {string[]} the warnings that hold for every record */
function armsWarnings(
    /** @type {Record<Arm, ReturnType<typeof provenance>>} */ arms,
    /** @type {Record<string, any>} */ pairing,
) {
    const out = arms.before.rulesHash === arms.after.rulesHash ? [] : ['rules differ between arms'];
    for (const arm of ARMS) {
        if (arms[arm].floorTrigger === null) {
            out.push(`${arm} has no floor setting`);
        }
    }
    if (pairing.onlyBefore.length + pairing.onlyAfter.length > 0) {
        out.push('some seeds are in one arm only');
    } else if (arms.before.seeds.join() !== arms.after.seeds.join()) {
        out.push('seeds are listed in a different order');
    }
    return out;
}

/**
 * @param {Record<string, any>} beforeReport the before report
 * @param {Record<string, any>} afterReport the after report
 * @param {Options} options the comparison rows and the lookups
 * @returns {{ schema: 1, arms: Record<Arm, any>, pairing: Record<string, any>, warnings: string[], records: Record<string, any>[] }}
 *   the companion export; seeds are paired by identity, both arms read in the before report's order
 */
export function buildEvidence(beforeReport, afterReport, options) {
    const reports = [withCurrentNames(beforeReport), withCurrentNames(afterReport)];
    const arms = { before: provenance(reports[0]), after: provenance(reports[1]) };
    const sorted = (/** @type {number[]} */ ids) => [...ids].sort((x, y) => x - y);
    const [b, a] = [new Set(reports[0].seeds), new Set(reports[1].seeds)];
    // In the before report's order, so an estimate sums exactly as the report's own mean does.
    const paired = [...b].filter((id) => a.has(id));
    const pairing = {
        paired: paired.length,
        onlyBefore: sorted([...b].filter((id) => !a.has(id))),
        onlyAfter: sorted([...a].filter((id) => !b.has(id))),
    };
    const sides = reports.map((report) => onSeeds(report, paired));
    const records = [...SCENE_BINDINGS, ...WORLD_BINDINGS].map((binding) =>
        recordOf(binding, { reports, sides, arms }, options),
    );
    return { schema: EVIDENCE_SCHEMA, arms, pairing, warnings: armsWarnings(arms, pairing), records };
}
