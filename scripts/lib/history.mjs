// The nightly eval history (docs/designs/improvement-loop.md, Phase 1): one JSON line per nightly report on the
// `eval-history` branch, and the segments the trend check compares within. Pure: the CLI reads and writes the files.
import { bootstrapInterval } from '../../js/evo/compare.js';
import { validateReport } from '../../js/evo/report.js';

/** The fields that start a new segment when any of them changes. */
export const SEGMENT_FIELDS = Object.freeze(['policy', 'configHash', 'seeds', 'ticks']);

const LINE_FIELDS = Object.freeze(['date', 'sha', ...SEGMENT_FIELDS, 'metrics']);

/**
 * @typedef {{values: (number | null)[], mean: number | null, low: number | null, high: number | null}} MetricLine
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
            .map((name) => [name, metricLine(report.metrics[name].values)]),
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
 * @param {Pick<HistoryLine, 'policy' | 'configHash' | 'seeds' | 'ticks'>} line a history line
 * @returns {string} the key its segment shares
 */
export function segmentKey(line) {
    return SEGMENT_FIELDS.map((field) => `${field}=${line[/** @type {'policy'} */ (field)]}`).join(' ');
}

/**
 * The newest segment: the newest line and the unbroken run of lines before it with the same key. A line with a
 * different key between two of the same key ends the segment, so a reverted config starts afresh.
 * @param {readonly HistoryLine[]} lines the history, oldest first
 * @param {string} [key] the segment to read (default: the newest line's)
 * @returns {HistoryLine[]} the segment's lines, oldest first; empty for an empty history or a key not at the end
 */
export function newestSegment(lines, key) {
    const want = key ?? (lines.length === 0 ? '' : segmentKey(lines[lines.length - 1]));
    const out = [];
    for (let i = lines.length - 1; i >= 0 && segmentKey(lines[i]) === want; i -= 1) {
        out.unshift(lines[i]);
    }
    return out;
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
