// What the trend check files (docs/designs/improvement-loop.md, Phase 1): one open `eval-trend` issue per metric and
// segment, and a comment on it only when the sha range is new. Pure: the CLI runs `gh`.

/** The label every trend issue carries. */
export const TREND_LABEL = 'eval-trend';

/**
 * @typedef {import('./trend.mjs').Flag} Flag
 * @typedef {{number: number, title: string, text: string}} OpenIssue an open issue, `text` its body and comments
 * @typedef {{kind: 'create', title: string, body: string} | {kind: 'comment', number: number, body: string}
 *   | {kind: 'skip', number: number, title: string}} IssueAction
 */

/**
 * @param {Flag} flag a flag
 * @returns {string} the issue title: one per metric and segment
 */
export const issueTitle = (flag) => `${flag.metric} worse (${flag.segment})`;

/**
 * @param {Flag} flag a flag
 * @returns {string} the marker naming the sha range, so a repeated range is not commented again
 */
export const rangeMarker = (flag) => `<!-- eval-trend range=${flag.first}..${flag.newest} -->`;

/**
 * @param {number | null} value a number
 * @returns {string} it to 4 significant figures, or `-`
 */
const fmt = (value) => (value === null ? '-' : String(Number(value.toPrecision(4))));

/**
 * @param {{mean: number | null, low: number | null, high: number | null}} level a mean and interval
 * @returns {string} `mean [low, high]`
 */
const show = (level) => `${fmt(level.mean)} [${fmt(level.low)}, ${fmt(level.high)}]`;

/**
 * @param {Flag} flag a flag
 * @param {string} [runUrl] the workflow run's link
 * @returns {string} the issue body or comment: the numbers, the sha range and the run link
 */
export function issueBody(flag, runUrl) {
    const effect = flag.effect === null ? '-' : `${fmt(flag.effect * 100)}%`;
    return [
        rangeMarker(flag),
        `\`${flag.metric}\` is worse on the newest two shas of segment \`${flag.segment}\` than on its first, at the`,
        `Bonferroni level ${fmt(flag.level)}.`,
        '',
        '| sha | role | mean [95% interval] |',
        '| --- | --- | --- |',
        `| ${flag.first} | first | ${show(flag.before)} |`,
        `| ${flag.previous} | previous | worse |`,
        `| ${flag.newest} | newest | ${show(flag.after)} |`,
        '',
        `Effect at the newest sha: ${effect}. Range: ${flag.first}..${flag.newest}.`,
        `Run: ${runUrl ?? '(local)'}`,
        '',
        `Reproduce: \`npm run eval -- --seeds ${flag.seeds}\` at ${flag.first} and ${flag.newest}, then`,
        '`npm run eval:compare` on the two reports.',
    ].join('\n');
}

/**
 * @param {readonly Flag[]} flags this run's flags
 * @param {readonly OpenIssue[]} open the open `eval-trend` issues
 * @param {string} [runUrl] the workflow run's link
 * @returns {IssueAction[]} one action per distinct metric and segment
 */
export function planIssues(flags, open, runUrl) {
    const seen = new Set();
    /** @type {IssueAction[]} */
    const actions = [];
    for (const flag of flags) {
        const title = issueTitle(flag);
        if (seen.has(title)) {
            continue;
        }
        seen.add(title);
        const issue = open.find((candidate) => candidate.title === title);
        if (issue === undefined) {
            actions.push({ kind: 'create', title, body: issueBody(flag, runUrl) });
        } else if (issue.text.includes(rangeMarker(flag))) {
            actions.push({ kind: 'skip', number: issue.number, title });
        } else {
            actions.push({ kind: 'comment', number: issue.number, body: issueBody(flag, runUrl) });
        }
    }
    return actions;
}
