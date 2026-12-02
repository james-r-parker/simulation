// The nightly eval history (docs/designs/improvement-loop.md, Phase 1): one JSON line per nightly report on the
// `eval-history` branch, and the segments the trend check compares within. Pure: the CLI reads and writes the files.
import { bootstrapInterval } from '../../js/evo/compare.js';
import { validateReport } from '../../js/evo/report.js';
import { configHash } from '../../js/sim/config.js';

/** The fields that start a new segment when any of them changes (`seedList`: reports on other seeds do not pair). */
export const SEGMENT_FIELDS = Object.freeze(['policy', 'configHash', 'seeds', 'ticks', 'seedList']);

const LINE_FIELDS = Object.freeze(['date', 'sha', ...SEGMENT_FIELDS, 'metrics']);

/**
 * @typedef {import('../../js/evo/report-pooled.js').PooledCell} PooledCell
 * @typedef {{values: (number | null)[], mean: number | null, low: number | null, high: number | null,
 *   pooled?: PooledCell[]}} MetricLine
 * @typedef {{date: string, sha: string, policy: string, configHash: string, seeds: number, ticks: number,
 *   seedList: number[], metrics: Record<string, MetricLine>}} HistoryLine
 */

/**
 * @param {(number | null)[]} values one metric's per-seed values
 * @returns {MetricLine} the values with their mean and 95% interval over the non-null ones; the interval is null under
 *   two non-null values, the mean null with none
 */
export function metricLine(values) {
    const present = values.filter((v) => v !== null);
    if (present.length === 0) {
        return { values: [...values], mean: null, low: null, high: null };
    }
    const mean = present.reduce((a, b) => a + b, 0) / present.length;
    const { low, high } = present.length < 2 ? { low: null, high: null } : bootstrapInterval(present);
    return { values: [...values], mean, low, high };
}

/**
 * @param {{values: (number | null)[], mean: number | null, pooled?: PooledCell[]}} metric a report's metric
 * @returns {MetricLine} its line; a pooled metric keeps its cells and its ratio-of-sums mean, with no interval (the
 *   interval of the seed ratios is not the pooled estimate's)
 */
function fromReport(metric) {
    if (metric.pooled === undefined) {
        return metricLine(metric.values);
    }
    return { values: [...metric.values], mean: metric.mean, low: null, high: null, pooled: metric.pooled };
}

/**
 * @param {Record<string, any>} report an eval report (`npm run eval`)
 * @param {string} date the run's date, YYYY-MM-DD
 * @returns {HistoryLine} its history line
 * @throws {Error} on a report that fails `validateReport` or a malformed date
 */
export function historyLine(report, date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw new Error(`history: date must be YYYY-MM-DD, got ${JSON.stringify(date)}`);
    }
    validateReport(report);
    const metrics = Object.fromEntries(
        Object.keys(report.metrics)
            .sort()
            .map((name) => [name, fromReport(report.metrics[name])]),
    );
    return {
        date,
        sha: report.sha,
        policy: report.policy,
        configHash: report.configHash,
        seeds: report.seeds.length,
        ticks: report.ticks,
        seedList: [...report.seeds],
        metrics,
    };
}

/**
 * @param {string} text the history file's contents (JSON lines; blank lines ignored)
 * @returns {HistoryLine[]} the lines, oldest first
 * @throws {Error} naming the line number and field when a line is not JSON or lacks a field
 */
export function parseHistory(text) {
    return text
        .split('\n')
        .map((raw, i) => ({ raw: raw.trim(), n: i + 1 }))
        .filter(({ raw }) => raw !== '')
        .map(({ raw, n }) => {
            let line;
            try {
                line = JSON.parse(raw);
            } catch (error) {
                throw new Error(`history line ${n}: not JSON (${/** @type {Error} */ (error).message})`, {
                    cause: error,
                });
            }
            const missing = LINE_FIELDS.find((field) => line[field] === undefined);
            if (missing !== undefined) {
                throw new Error(`history line ${n}: missing field ${missing}`);
            }
            return line;
        });
}

/**
 * @param {Pick<HistoryLine, 'policy' | 'configHash' | 'seeds' | 'ticks' | 'seedList'>} line a history line
 * @returns {string} the key its segment shares
 */
export function segmentKey(line) {
    return SEGMENT_FIELDS.map((field) =>
        field === 'seedList'
            ? `seedList=${seedSpan(line.seedList)}`
            : `${field}=${line[/** @type {'policy'} */ (field)]}`,
    ).join(' ');
}

/**
 * @param {readonly number[]} seeds a seed list
 * @returns {string} `first-last` for a consecutive run, else a hash of the list
 */
function seedSpan(seeds) {
    const consecutive = seeds.every((seed, i) => i === 0 || seed === seeds[i - 1] + 1);
    return consecutive && seeds.length > 0 ? `${seeds[0]}-${seeds[seeds.length - 1]}` : `#${configHash({ seeds })}`;
}

/**
 * The newest segment of a lane. A lane is the lines of one policy and seed count: the nightly's 16- and 32-seed runs
 * interleave, so a line of another lane neither joins nor breaks a segment. Within the lane the segment is the newest line
 * and the unbroken run before it with the same key, so a reverted config starts afresh.
 * @param {readonly HistoryLine[]} lines the history, oldest first
 * @param {string} [key] the segment to read (default: the newest line's)
 * @returns {HistoryLine[]} the segment's lines, oldest first; empty for an empty history or a key not at its lane's end
 */
export function newestSegment(lines, key) {
    const want = key ?? (lines.length === 0 ? '' : segmentKey(lines[lines.length - 1]));
    const first = lines.find((line) => segmentKey(line) === want);
    const lane = first === undefined ? [] : lines.filter((line) => laneOf(line) === laneOf(first));
    const out = [];
    for (let i = lane.length - 1; i >= 0 && segmentKey(lane[i]) === want; i -= 1) {
        out.unshift(lane[i]);
    }
    return out;
}

/**
 * @param {Pick<HistoryLine, 'policy' | 'seeds'>} line a history line
 * @returns {string} its lane: the policy and seed count
 */
const laneOf = (line) => `${line.policy} ${line.seeds}`;

/**
 * @param {readonly HistoryLine[]} lines the history, oldest first
 * @returns {HistoryLine[][]} each lane's newest segment, lanes in the order they first appear
 */
export function currentSegments(lines) {
    const lanes = [...new Set(lines.map(laneOf))];
    return lanes.map((lane) => newestSegment(lines.filter((line) => laneOf(line) === lane)));
}

/**
 * @param {readonly HistoryLine[]} lines the history
 * @param {{sha: string, policy: string, seeds: number}} run a run about to be made
 * @returns {boolean} whether a line already holds this sha, policy and seed count (the nightly skips the run)
 */
export function alreadyRecorded(lines, { sha, policy, seeds }) {
    return lines.some((line) => line.sha === sha && line.policy === policy && line.seeds === seeds);
}

/**
 * @param {string} text the history file's contents
 * @param {HistoryLine} line the line to append
 * @returns {string} the contents with the line appended, ending in a newline
 */
export function appendLine(text, line) {
    const base = text === '' || text.endsWith('\n') ? text : `${text}\n`;
    return `${base}${JSON.stringify(line)}\n`;
}
