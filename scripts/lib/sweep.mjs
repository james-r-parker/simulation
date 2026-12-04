// The config sweep's rules (docs/designs/improvement-loop.md, Phase 2): which sweeps are refused, what makes a value a
// candidate and then a winner, and the shape of the sweep file. Pure: `scripts/sweep.mjs` runs the evals and git.
import { compareReports, MIN_SEEDS, metricDirection } from '../../js/evo/compare.js';
import { METRICS, minSeedsFor } from '../../js/evo/metric-registry/index.js';
import { metricStatus } from '../../js/evo/metric-registry/status.js';
import { brainLayout, inputOffsets } from '../../js/sim/brain-layout.js';
import { createConfig } from '../../js/sim/config.js';
import { DEFAULTS } from '../../js/sim/config-defaults.js';

/** Keys that size the brain: a sweep changes rules, never the layout champions are saved in. */
export const LAYOUT_KEYS = Object.freeze(['brainHidden', 'rayCount']);
/** The seeds of each set: 1 to 16 explore, 17 to 32 confirm (`evals/seeds.json`). */
export const SWEEP_SEEDS = 16;
/** The ticks each eval runs. */
export const SWEEP_TICKS = 200000;
/** The family-wise error rate the Bonferroni level holds, as in the trend check. */
export const FAMILY_ALPHA = 0.05;
/** The level a single pre-chosen metric (`--primary`) is judged at. */
export const PRIMARY_LEVEL = 0.95;
/** The sweep file's format version. */
export const SWEEP_VERSION = 1;

const NAME = /^[A-Za-z][A-Za-z0-9]*$/;
const POLICY = /^[a-z0-9][a-z0-9-]*$/;
const METRIC = /^[a-z0-9_.@]+$/;
const JUDGED = ['better', 'worse', 'no-difference'];

/**
 * @typedef {number | boolean} Value a swept config value
 * @typedef {{key: string, values: Value[], primary: string, policy: string, ticks: number, seeds: number}} SweepPlan
 * @typedef {{metric: string, verdict: string, effect: number | null, before: number | null, after: number | null,
 *   low: number | null, high: number | null}} PrimaryRow
 * @typedef {{level: number, family: number, primary: PrimaryRow | null, worse: string[], better: string[]}} Verdict
 */

/**
 * @param {string} text one `--values` item
 * @returns {Value} a finite number, or a boolean
 * @throws {Error} when it is neither
 */
export function parseValue(text) {
    if (text === 'true' || text === 'false') {
        return text === 'true';
    }
    const n = text.trim() === '' ? NaN : Number(text);
    if (!Number.isFinite(n)) {
        throw new Error(`sweep: value ${JSON.stringify(text)} is not a number or true/false`);
    }
    return n;
}

/**
 * @param {string} key a config key
 * @param {Value} value a value for it
 * @returns {{layout: boolean, error: string | null}} whether the value changes `brainLayout` (or the key is a layout
 *   key), and why the config refuses it, if it does
 */
function probe(key, value) {
    try {
        const shape = (/** @type {Readonly<Record<string, any>>} */ c) =>
            JSON.stringify([brainLayout(c), inputOffsets(c)]);
        const changed = shape(createConfig()) !== shape(createConfig({ [key]: value }));
        return { layout: LAYOUT_KEYS.includes(key) || changed, error: null };
    } catch (error) {
        return { layout: false, error: error instanceof Error ? error.message : String(error) };
    }
}

/**
 * @param {string} metric a metric name
 * @param {number} seeds the seeds each set runs
 * @returns {string | null} why the metric cannot carry a verdict, or null
 */
function primaryProblem(metric, seeds) {
    const direction = metricDirection(metric);
    if (!METRIC.test(metric) || direction === null) {
        return `sweep: --primary ${metric} is not a registered metric`;
    }
    if (direction === 'watch') {
        return `sweep: --primary ${metric} has no direction (a watch metric never reads better)`;
    }
    const entry = Object.hasOwn(METRICS, metric) ? METRICS[/** @type {'eval.diversity'} */ (metric)] : null;
    if (entry === null || metricStatus(entry) !== 'verified') {
        return `sweep: --primary ${metric} is not verified, so it gets no verdict`;
    }
    return minSeedsFor(metric) > seeds ? `sweep: --primary ${metric} needs ${minSeedsFor(metric)} seeds` : null;
}

/**
 * @param {string} key the config key
 * @param {Value} value one value
 * @param {Value} current the default
 * @returns {string[]} why the value is refused
 */
function valueProblems(key, value, current) {
    if (typeof value !== typeof current) {
        return [`sweep: ${key} is a ${typeof current}, got ${JSON.stringify(value)}`];
    }
    if (value === current) {
        return [`sweep: ${key} ${JSON.stringify(value)} is the default`];
    }
    const { layout, error } = probe(key, value);
    if (error !== null) {
        return [`sweep: ${key} ${JSON.stringify(value)} is refused by the config: ${error}`];
    }
    return layout ? [`sweep: ${key} ${JSON.stringify(value)} changes the brain layout`] : [];
}

/**
 * @param {string} key the config key
 * @param {readonly Value[]} values the values to try
 * @param {Readonly<Record<string, any>>} defaults the default config
 * @returns {string[]} why the key or a value is refused
 */
function keyProblems(key, values, defaults) {
    if (LAYOUT_KEYS.includes(key)) {
        return [`sweep: ${key} changes the brain layout; a sweep never changes it`];
    }
    if (!NAME.test(key) || !Object.hasOwn(defaults, key)) {
        return [`sweep: ${key} is not a config key`];
    }
    const current = defaults[key];
    if (typeof current !== 'number' && typeof current !== 'boolean') {
        return [`sweep: ${key} is not a number or a boolean, so one line of config-defaults.js cannot move it`];
    }
    if (values.length === 0) {
        return ['sweep: --values names no value'];
    }
    return values.flatMap((value) => valueProblems(key, value, current));
}

/**
 * @param {SweepPlan} plan the requested sweep
 * @param {Readonly<Record<string, any>>} [defaults] the default config (`DEFAULTS`)
 * @returns {string[]} every reason the sweep is refused; empty when it may run
 */
export function sweepProblems(plan, defaults = DEFAULTS) {
    const { key, values, primary, policy, seeds } = plan;
    const problems = [];
    if (seeds < MIN_SEEDS) {
        problems.push(`sweep: ${seeds} seeds is under the ${MIN_SEEDS} that compareReports accepts`);
    }
    if (seeds > SWEEP_SEEDS) {
        problems.push(`sweep: ${seeds} seeds leaves no room to confirm on the next ${seeds} (32 fixed seeds)`);
    }
    if (!POLICY.test(policy)) {
        problems.push(`sweep: policy ${JSON.stringify(policy)} is not a plain name`);
    }
    problems.push(...keyProblems(key, values, defaults));
    const bad = primaryProblem(primary, seeds);
    return bad === null ? problems : [...problems, bad];
}

/**
 * @param {import('../../js/evo/compare.js').CompareRow[]} rows comparison rows
 * @returns {number} how many carry a verdict
 */
const judgedCount = (rows) => rows.filter((row) => JUDGED.includes(row.verdict)).length;

/**
 * @param {import('../../js/evo/compare.js').CompareRow} row the primary's comparison row
 * @returns {PrimaryRow} the fields a sweep file keeps
 */
function primaryRow({ metric, verdict, effect, before, after, low, high }) {
    return { metric, verdict, effect, before, after, low, high };
}

/**
 * Compares a value's report with the default's. The `--primary` metric is one hypothesis chosen before the run, so it
 * is read at the 95% level; every other directional metric is a possible harm and is read at the Bonferroni level
 * over all the metrics that carry a verdict (as the trend check does).
 * @param {Record<string, any>} before the default's report
 * @param {Record<string, any>} after the value's report
 * @param {{key: string, primary: string}} what the swept key and the primary metric
 * @returns {Verdict} the primary's row, and the other metrics `worse` and `better` at the Bonferroni level
 */
export function verdictOf(before, after, { key, primary }) {
    const options = { allowConfigDiff: [key] };
    const single = compareReports(before, after, { ...options, level: PRIMARY_LEVEL }).rows;
    const family = judgedCount(single);
    const level = 1 - FAMILY_ALPHA / Math.max(1, family);
    const others = compareReports(before, after, { ...options, level }).rows.filter((r) => r.metric !== primary);
    const named = (/** @type {string} */ verdict) => others.filter((r) => r.verdict === verdict).map((r) => r.metric);
    const row = single.find((r) => r.metric === primary);
    return {
        level,
        family,
        primary: row === undefined ? null : primaryRow(row),
        worse: named('worse'),
        better: named('better'),
    };
}

/**
 * @param {Verdict} verdict a value's verdict on the explore seeds
 * @returns {boolean} `better` on the primary and `worse` on no other directional metric
 */
export function isCandidate(verdict) {
    return verdict.primary?.verdict === 'better' && verdict.worse.length === 0;
}

/**
 * @param {Verdict | null} verdict a candidate's verdict on the confirm seeds
 * @returns {boolean} still `better` on the primary
 */
export function isWinner(verdict) {
    return verdict !== null && verdict.primary?.verdict === 'better';
}

/**
 * @typedef {object} ValueResult
 * @property {Value} value the value
 * @property {{explore: string, confirm: string | null}} reports the report paths
 * @property {Verdict} explore the verdict on seeds 1 to 16
 * @property {boolean} candidate whether it passed the explore rule
 * @property {Verdict | null} confirm the verdict on seeds 17 to 32 (null for a value that was not a candidate)
 * @property {boolean} winner whether it is still better there
 */

/**
 * @param {readonly ValueResult[]} results the per-value results
 * @returns {Value | null} the winning value with the largest effect on the primary, or null when none won
 */
export function bestWinner(results) {
    const winners = results.filter((r) => r.winner);
    const effect = (/** @type {ValueResult} */ r) => Math.abs(r.confirm?.primary?.effect ?? 0);
    const best = winners.reduce((a, b) => (effect(b) > effect(a) ? b : a), winners[0]);
    return best === undefined ? null : best.value;
}

/**
 * @param {SweepPlan & {date: string, baseline: {explore: string, confirm: string | null}, results: ValueResult[]}} input
 *   the plan, the day, the default's report paths and the per-value results
 * @returns {Record<string, any>} the sweep file (`evals/sweeps/<key>-<date>.json`): per value the report artifact paths
 *   and each verdict, for both seed sets
 */
export function sweepFile({ key, values, primary, policy, ticks, seeds, date, baseline, results }) {
    return {
        version: SWEEP_VERSION,
        date,
        key,
        default: DEFAULTS[key],
        values,
        primary,
        policy,
        ticks,
        seedSets: { explore: { seedOffset: 0, seeds }, confirm: { seedOffset: seeds, seeds } },
        baseline,
        results,
        winner: bestWinner(results),
    };
}

/**
 * @param {string} key the swept key
 * @param {string} date `YYYY-MM-DD`
 * @returns {string} the sweep file's path
 */
export const sweepPath = (key, date) => `evals/sweeps/${key}-${date}.json`;
