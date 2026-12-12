// The exposure and sensitivity section of docs/scene-scorecard.md (docs/designs/scene-evidence.md): per detector, how
// many seeds it read and why not the others, its estimate and what it is divided by, and what change a comparison can
// see. Formatting only; the bar is `mdeAgainstBar`.
import { SCENE_BINDINGS, WORLD_BINDINGS } from '../../js/evo/metric-registry/scene-evidence.js';
import { MAX_RELATIVE_MDE, mdeAgainstBar } from '../../js/evo/metric-registry/status.js';
import { pooledEstimate } from '../../js/evo/report-pooled.js';
import { detectorActivity } from '../../js/evo/metric-registry/scene-activity.js';
import { renderTable } from '../metrics-doc.mjs';

/** @typedef {import('../../js/evo/metric-registry/entry.js').MetricEntry} Entry */

/** Units whose values are differences of shares, printed in percentage points. */
const SHARE_DIFFERENCES = ['share difference', 'share change'];

/** Untagged metrics shown beside the detectors: a span that was never read stays apart from an observed 0. */
export const DIAGNOSTICS = Object.freeze(['eval.rally_bite_share', 'eval.gene_sd.speed', 'eval.gene_edge_share']);

/**
 * @param {number} value a number
 * @returns {string} the value to four significant figures
 */
export const num = (value) => String(Number(value.toPrecision(4)));

/**
 * @param {Entry} entry a registry entry
 * @returns {string} its detectable change at 64 seeds: percentage points for a share, else a percentage of the mean,
 *   with the percentage points it comes to for a difference of shares
 */
export function mde64(entry) {
    const value = entry.power?.mde64;
    if (value === undefined || entry.power === null) {
        return '-';
    }
    if (value === null) {
        return 'none';
    }
    if (entry.unit === 'share') {
        return `${num(value * 100)} pp`;
    }
    const relative = `${(value * 100).toFixed(0)}%`;
    const points = num(value * Math.abs(entry.power.referenceMean) * 100);
    return SHARE_DIFFERENCES.includes(entry.unit) ? `${relative} (${points} pp)` : relative;
}

/**
 * @param {Entry} entry a registry entry
 * @returns {string} the detectable change in the bar's own terms, and the bar (`mdeAgainstBar`)
 */
function againstBar(entry) {
    const value = entry.power?.mde64 ?? null;
    if (entry.power === null || value === null) {
        return '-';
    }
    const flags = { signed: entry.signed, flat: entry.expectedFlat !== null && entry.expectedFlat !== undefined };
    const { change, bar } = mdeAgainstBar(entry.unit, value, entry.power.referenceMean, flags);
    return `${num(change)} of ${num(bar)} (${bar === MAX_RELATIVE_MDE ? 'relative' : 'absolute'})`;
}

/**
 * @param {Record<string, any> | undefined} metric a report metric
 * @returns {string} how many seeds had no value for each recorded reason, `-` when every seed has one
 */
function nullReasons(metric) {
    /** @type {Map<string, number>} */
    const counts = new Map();
    (metric?.values ?? []).forEach((/** @type {number | null} */ value, /** @type {number} */ i) => {
        if (value === null) {
            const reason = metric?.reasons?.[i] || 'reason not recorded';
            counts.set(reason, (counts.get(reason) ?? 0) + 1);
        }
    });
    const parts = [...counts.keys()].sort().map((reason) => `${reason} x${counts.get(reason)}`);
    return parts.length === 0 ? '-' : parts.join('; ');
}

/**
 * @param {string} name the metric
 * @param {Record<string, any> | undefined} metric its report entry
 * @returns {string} the pooled sums with the seeds that contribute, else the binding's denominator, whose total a
 *   report does not keep
 */
function exposure(name, metric) {
    if (metric?.pooled !== undefined) {
        const cells = /** @type {{ num: number, den: number }[]} */ (metric.pooled);
        const sum = (/** @type {'num' | 'den'} */ key) =>
            cells.reduce((/** @type {number} */ total, cell) => total + cell[key], 0);
        const seeds = cells.filter((c) => c.den > 0).length;
        return `${Math.round(sum('num'))} / ${Math.round(sum('den'))} over ${seeds} seeds`;
    }
    const binding = [...SCENE_BINDINGS, ...WORLD_BINDINGS].find((b) => b.metric === name);
    return binding === undefined ? '-' : `total not recorded: ${binding.denominator}`;
}

/**
 * @param {Entry} entry a registry entry
 * @param {Record<string, any> | undefined} metric its report entry
 * @returns {string} the arm estimate in the registry's unit: the ratio of sums for a pooled metric, percentage points
 *   for a difference of shares
 */
function estimate(entry, metric) {
    const live = /** @type {number[]} */ (
        (metric?.values ?? []).filter((/** @type {number | null} */ v) => v !== null)
    );
    const perSeed = live.length === 0 ? null : live.reduce((a, b) => a + b, 0) / live.length;
    const value = metric?.pooled === undefined ? perSeed : pooledEstimate(metric.pooled);
    if (value === null) {
        return '-';
    }
    return SHARE_DIFFERENCES.includes(entry.unit) ? `${num(value * 100)} pp` : num(value);
}

/**
 * @param {string} name the metric
 * @param {Entry} entry its registry entry
 * @param {Record<string, any> | undefined} metric its report entry
 * @returns {string[]} its row
 */
function row(name, entry, metric) {
    const values = metric?.values ?? [];
    const read = values.filter((/** @type {number | null} */ v) => v !== null).length;
    return [
        `\`${name}\``,
        detectorActivity(values),
        `${read}/${values.length}`,
        entry.unit,
        estimate(entry, metric),
        exposure(name, metric),
        String(entry.minSeeds ?? '-'),
        String(entry.power?.fpr64 ?? '-'),
        mde64(entry),
        againstBar(entry),
        nullReasons(metric),
    ];
}

/**
 * @param {Readonly<Record<string, Entry>>} metrics the registry
 * @param {Record<string, any>} report a report with current metric names
 * @param {readonly string[]} names the metrics to show, in order
 * @returns {string[]} the Markdown lines of the section
 */
export function sensitivitySection(metrics, report, names) {
    const head = ['Metric', 'Activity', 'Seeds', 'Unit', 'Estimate', 'Exposure'];
    const tail = ['Min seeds', 'FPR 64', 'MDE 64', 'Against the bar', 'Null reasons'];
    const rows = names.map((name) => row(name, metrics[name], report.metrics[name]));
    return [
        '## Exposure and sensitivity',
        '',
        'The four world headlines, every detector above and three untagged diagnostics. **Seeds** is the seeds with a value over those run. **Against the',
        "bar** is the detectable change at 64 seeds on the registry's own comparison scale; a change equal to the bar passes.",
        '',
        ...renderTable([[...head, ...tail], ...rows]),
    ];
}
