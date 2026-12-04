// The dashboard's data (docs/designs/improvement-loop.md, Phase 3): every metric's nightly mean and interval per
// segment, the experiments and merges to mark on it, and the newest retro. Pure: `scripts/dashboard-data.mjs` reads
// the files and writes `evals/dashboard/data.json`.
import { segmentKey } from './history.mjs';

/**
 * @typedef {{date: string, sha: string, mean: number | null, low: number | null, high: number | null}} Point
 * @typedef {{key: string, policy: string, seeds: number, ticks: number, configHash: string, from: string, to: string,
 *   shas: number}} SegmentInfo
 */

/**
 * Splits the history into segments: within a lane (one policy and seed count) a segment is an unbroken run of lines with
 * the same key, as the trend check reads it, so the 16- and 32-seed nightlies interleave without ending each other.
 * @param {readonly import('./history.mjs').HistoryLine[]} lines the history, oldest first
 * @returns {import('./history.mjs').HistoryLine[][]} the segments, by their first line's position in the history
 */
export function splitSegments(lines) {
    /** @type {Map<string, import('./history.mjs').HistoryLine[][]>} */
    const lanes = new Map();
    for (const line of lines) {
        const lane = `${line.policy} ${line.seeds}`;
        const runs = lanes.get(lane) ?? [];
        const last = runs[runs.length - 1];
        if (last !== undefined && segmentKey(last[0]) === segmentKey(line)) {
            last.push(line);
        } else {
            runs.push([line]);
        }
        lanes.set(lane, runs);
    }
    const first = (/** @type {{sha: string}[]} */ run) => lines.indexOf(/** @type {any} */ (run[0]));
    return [...lanes.values()].flat().sort((a, b) => first(a) - first(b));
}

/**
 * @param {readonly import('./history.mjs').HistoryLine[]} segment one segment
 * @returns {SegmentInfo} what the page labels it with
 */
function describeSegment(segment) {
    const head = segment[0];
    return {
        key: segmentKey(head),
        policy: head.policy,
        seeds: head.seeds,
        ticks: head.ticks,
        configHash: head.configHash,
        from: head.date,
        to: segment[segment.length - 1].date,
        shas: new Set(segment.map((l) => l.sha)).size,
    };
}

/**
 * @param {readonly import('./history.mjs').HistoryLine[]} lines the history, oldest first
 * @returns {{segments: SegmentInfo[], metrics: Record<string, {segment: number, points: Point[]}[]>}} the segments and,
 *   per metric (sorted by name), one series per segment that has the metric; the values and pooled cells stay in the history
 */
export function seriesByMetric(lines) {
    const segments = splitSegments(lines);
    /** @type {Record<string, {segment: number, points: Point[]}[]>} */
    const metrics = {};
    segments.forEach((segment, index) => {
        /** @type {Map<string, Point[]>} */
        const points = new Map();
        for (const line of segment) {
            for (const [name, m] of Object.entries(line.metrics)) {
                const list = points.get(name) ?? [];
                list.push({ date: line.date, sha: line.sha, mean: m.mean, low: m.low, high: m.high });
                points.set(name, list);
            }
        }
        for (const [name, list] of points) {
            (metrics[name] ??= []).push({ segment: index, points: list });
        }
    });
    return {
        segments: segments.map(describeSegment),
        metrics: Object.fromEntries(
            Object.keys(metrics)
                .sort()
                .map((name) => [name, metrics[name]]),
        ),
    };
}

/**
 * @param {readonly Record<string, any>[]} ledger the ledger records
 * @returns {{id: string, date: string, hypothesis: string, effect: string, outcome: string | null}[]} one marker per
 *   record, in id order
 */
export function experimentMarkers(ledger) {
    return ledger.map((e) => ({
        id: e.id,
        date: e.date,
        hypothesis: String(e.hypothesis).slice(0, 200),
        effect: e.effect,
        outcome: e.outcome ?? null,
    }));
}

/**
 * @param {string} log `git log --first-parent --format=%cs%x09%h%x09%s` of main, newest first
 * @returns {{date: string, sha: string, title: string}[]} one marker per merge commit (`Merge pull request #n`), oldest
 *   first
 */
export function mergeMarkers(log) {
    return log
        .split('\n')
        .map((row) => row.split('\t'))
        .filter(([date, sha, title]) => date && sha && title?.startsWith('Merge pull request'))
        .map(([date, sha, title]) => ({ date, sha, title }))
        .reverse();
}

/**
 * @param {object} input what the CLI read
 * @param {readonly import('./history.mjs').HistoryLine[]} input.lines the history
 * @param {readonly Record<string, any>[]} input.ledger the ledger
 * @param {readonly Record<string, any>[]} input.retros the retros, any order
 * @param {string} input.mergeLog `git log` rows of main (empty when unavailable)
 * @param {string} input.generated `YYYY-MM-DD`
 * @returns {Record<string, any>} the contents of `evals/dashboard/data.json`
 */
export function buildDashboard({ lines, ledger, retros, mergeLog, generated }) {
    const newest = [...retros].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1))).pop() ?? null;
    return {
        version: 1,
        generated,
        ...seriesByMetric(lines),
        experiments: experimentMarkers(ledger),
        merges: mergeMarkers(mergeLog),
        retro: newest,
    };
}
