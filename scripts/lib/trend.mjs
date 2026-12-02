// The nightly trend check (docs/designs/improvement-loop.md, Phase 1): within each lane's newest history segment, is a
// decision metric worse on the newest two shas than on the segment's first? Pure: the CLI reads the file and files
// the issues.
import { compareReports } from '../../js/evo/compare.js';
import { GUARD_METRICS } from '../../js/evo/keep-rule.js';
import { METRICS, minSeedsFor } from '../../js/evo/metric-registry/index.js';
import { metricStatus } from '../../js/evo/metric-registry/status.js';
import { headlineNames } from './compare-headlines.mjs';
import { currentSegments, segmentKey } from './history.mjs';

/** The family-wise error rate the Bonferroni level holds. */
export const FAMILY_ALPHA = 0.05;
/** The fewest distinct shas a segment needs before it reports. */
export const MIN_SHAS = 3;

/**
 * @typedef {import('./history.mjs').HistoryLine} HistoryLine
 * @typedef {{mean: number | null, low: number | null, high: number | null}} Level
 * @typedef {{metric: string, segment: string, seeds: number, first: string, previous: string, newest: string,
 *   level: number, before: Level, after: Level, effect: number | null}} Flag
 * @typedef {{segment: string, seeds: number, shas: string[], family: string[], level: number | null,
 *   skipped: string | null, flags: Flag[]}} SegmentResult
 */

/**
 * @param {string} name a metric name
 * @returns {boolean} whether the registry holds it as `verified`
 */
const verified = (name) =>
    Object.hasOwn(METRICS, name) && metricStatus(METRICS[/** @type {'eval.diversity'} */ (name)]) === 'verified';

/**
 * The decision metrics a segment of `seeds` seeds can judge: the headlines and the keep rule's guards that are
 * `verified` and whose `minSeedsFor` is at most `seeds`.
 * @param {number} seeds the segment's seed count
 * @param {{names?: readonly string[], seedsFor?: (metric: string) => number, isVerified?: (metric: string) => boolean}}
 *   [options] the candidate names and the lookups (defaults: the registry's)
 * @returns {string[]} the family, sorted
 */
export function trendFamily(seeds, { names, seedsFor = minSeedsFor, isVerified = verified } = {}) {
    const candidates = names ?? [...headlineNames(), ...GUARD_METRICS];
    return [...new Set(candidates)].filter((name) => isVerified(name) && seedsFor(name) <= seeds).sort();
}

/**
 * @param {readonly HistoryLine[]} segment a segment, oldest first
 * @returns {HistoryLine[]} the newest line of each distinct sha, ordered by that line
 */
export function distinctShas(segment) {
    const last = new Map(segment.map((line, i) => [line.sha, i]));
    return segment.filter((line, i) => last.get(line.sha) === i);
}

/**
 * @param {HistoryLine} line a history line
 * @param {readonly string[]} family the metrics to keep
 * @returns {Record<string, any>} a report `compareReports` accepts, holding only the family's metrics
 */
export function asReport(line, family) {
    const metrics = Object.fromEntries(
        family
            .filter((name) => Object.hasOwn(line.metrics, name))
            .map((name) => {
                const { values, pooled } = line.metrics[name];
                return [name, pooled === undefined ? { values } : { values, pooled }];
            }),
    );
    return {
        policy: line.policy,
        config: { configHash: line.configHash },
        ticks: line.ticks,
        seeds: line.seedList,
        sha: line.sha,
        metrics,
    };
}

/**
 * @param {HistoryLine} line a history line
 * @param {string} metric a metric
 * @returns {Level} its mean and interval on the line
 */
function levelOf(line, metric) {
    const { mean = null, low = null, high = null } = line.metrics[metric] ?? {};
    return { mean, low, high };
}

/**
 * @param {readonly HistoryLine[]} segment one segment, oldest first
 * @param {{family?: (seeds: number) => string[]}} [options] the family lookup (default `trendFamily`)
 * @returns {SegmentResult} the segment's flags, or why it was skipped
 */
export function segmentTrends(segment, { family = trendFamily } = {}) {
    const head = segment[segment.length - 1];
    const shas = distinctShas(segment);
    const names = family(head.seeds);
    const base = { segment: segmentKey(head), seeds: head.seeds, shas: shas.map((line) => line.sha), family: names };
    if (shas.length < MIN_SHAS) {
        return { ...base, level: null, skipped: `${shas.length} distinct shas, need ${MIN_SHAS}`, flags: [] };
    }
    if (names.length === 0) {
        return { ...base, level: null, skipped: `no verified decision metric at ${head.seeds} seeds`, flags: [] };
    }
    const level = 1 - FAMILY_ALPHA / names.length;
    const [first, previous, newest] = [shas[0], shas[shas.length - 2], shas[shas.length - 1]];
    const verdicts = (/** @type {HistoryLine} */ line) =>
        new Map(
            compareReports(asReport(first, names), asReport(line, names), { level }).rows.map((r) => [r.metric, r]),
        );
    const [atPrevious, atNewest] = [verdicts(previous), verdicts(newest)];
    const flags = names
        .filter((name) => atPrevious.get(name)?.verdict === 'worse' && atNewest.get(name)?.verdict === 'worse')
        .map((metric) => ({
            metric,
            segment: base.segment,
            seeds: head.seeds,
            first: first.sha,
            previous: previous.sha,
            newest: newest.sha,
            level,
            before: levelOf(first, metric),
            after: levelOf(newest, metric),
            effect: atNewest.get(metric)?.effect ?? null,
        }));
    return { ...base, level, skipped: null, flags };
}

/**
 * @param {readonly HistoryLine[]} lines the whole history, oldest first
 * @param {{family?: (seeds: number) => string[]}} [options] passed to `segmentTrends`
 * @returns {SegmentResult[]} one result per lane's newest segment (policy and seed count)
 */
export function detectTrends(lines, options) {
    return currentSegments(lines).map((segment) => segmentTrends(segment, options));
}
