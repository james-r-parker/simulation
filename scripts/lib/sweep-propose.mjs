// What a sweep proposal changes (docs/designs/improvement-loop.md, Phase 2): the default in `js/sim/config-defaults.js`,
// the golden world hashes and the `library/seasons.json` entry, plus the draft PR's title and body. Pure: the git and
// `gh` side is `sweep-git.mjs`.
import { movesUnreleasedSeason } from './release-check.mjs';

/**
 * @param {import('./sweep.mjs').Value} value a config value
 * @returns {string} its JavaScript literal
 */
const literal = (value) => String(value);

/**
 * @param {string} source `js/sim/config-defaults.js`
 * @param {{key: string, from: import('./sweep.mjs').Value, to: import('./sweep.mjs').Value}} change the key, the value
 *   the sweep measured against and the winning value
 * @returns {string} the source with that one line changed
 * @throws {Error} when the key is not defined on exactly one line holding the old value (the default moved since the
 *   sweep, or the key lives in another file)
 */
export function editDefault(source, { key, from, to }) {
    const line = new RegExp(`^( {4}${key}: )${literal(from).replace(/[.+]/g, '\\$&')}(,.*)$`, 'gm');
    const found = source.match(line) ?? [];
    if (found.length !== 1) {
        throw new Error(
            `sweep: config-defaults.js has ${found.length} lines "${key}: ${literal(from)}," (need 1); the default moved`,
        );
    }
    return source.replace(line, `$1${literal(to)}$2`);
}

/**
 * @param {string} goldenText `test/sim/golden.json`
 * @param {{cases: readonly string[], shortCases: readonly string[]}} hashes the new world hashes, in file order
 * @returns {string} the file with them pinned
 * @throws {Error} when the counts differ from the file's
 */
export function pinGolden(goldenText, hashes) {
    const golden = JSON.parse(goldenText);
    for (const set of /** @type {const} */ (['cases', 'shortCases'])) {
        if (golden[set].length !== hashes[set].length) {
            throw new Error(`sweep: golden ${set} has ${golden[set].length} cases, got ${hashes[set].length} hashes`);
        }
        golden[set].forEach((/** @type {{worldHash: string}} */ c, /** @type {number} */ i) => {
            c.worldHash = hashes[set][i];
        });
    }
    return `${JSON.stringify(golden, null, 2)}\n`;
}

/**
 * Moves the newest season's `rulesHash` while it has no release, else opens the next season (same layout).
 * @param {string} seasonsText `library/seasons.json`
 * @param {{rulesHash: string, tags: readonly string[], today: string}} input the new hash, the repository's tags and
 *   the day
 * @returns {string} the new file
 */
export function nextSeasons(seasonsText, { rulesHash, tags, today }) {
    const seasons = JSON.parse(seasonsText);
    const newest = seasons[seasons.length - 1];
    const draft = JSON.stringify([...seasons.slice(0, -1), { ...newest, rulesHash }]);
    if (movesUnreleasedSeason(seasonsText, draft, tags)) {
        return `${JSON.stringify(JSON.parse(draft), null, 2)}\n`;
    }
    const next = {
        season: newest.season + 1,
        rulesHash,
        layout: newest.layout,
        opened: today,
        major: newest.major + 1,
    };
    return `${JSON.stringify([...seasons, next], null, 2)}\n`;
}

/**
 * @param {string} key the swept key
 * @param {string} date `YYYY-MM-DD`
 * @returns {string} the proposal's branch
 */
export const branchName = (key, date) => `chore/sweep-${key}-${date}`;

/**
 * @param {Record<string, any>} file a sweep file
 * @returns {string} the conventional, breaking subject (`rulesHash` changes)
 */
export function proposalTitle(file) {
    return `feat(sim)!: sweep ${file.key} ${file.default} -> ${file.winner} (${file.primary} better on 32 seeds)`;
}

const pct = (/** @type {number | null | undefined} */ e) =>
    e === null || e === undefined ? '-' : `${e >= 0 ? '+' : ''}${(e * 100).toFixed(1)}%`;

/**
 * @param {Record<string, any> | null} v a verdict
 * @returns {string} a table cell: the primary's verdict and effect, and the other metrics read worse
 */
function cell(v) {
    if (v === null) {
        return 'not run';
    }
    const worse = v.worse.length === 0 ? '' : `, worse: ${v.worse.join(' ')}`;
    return `${v.primary?.verdict ?? '-'} ${pct(v.primary?.effect)}${worse}`;
}

/**
 * @param {Record<string, any>} file a sweep file
 * @returns {string[]} the markdown table of every value with both seed sets' verdicts
 */
export function sweepTable(file) {
    const head = ['| value | seeds 1-16 | candidate | seeds 17-32 | winner |', '| --- | --- | --- | --- | --- |'];
    const rows = file.results.map(
        (/** @type {Record<string, any>} */ r) =>
            `| ${r.value} | ${cell(r.explore)} | ${r.candidate ? 'yes' : 'no'} | ${cell(r.confirm)} | ${r.winner ? 'yes' : 'no'} |`,
    );
    return [...head, ...rows];
}

/**
 * @param {Record<string, any>} file a sweep file
 * @param {{sweepFile: string, rulesHash: string}} paths where the sweep file lands, and the new rules hash
 * @returns {string} the draft PR's body
 */
export function proposalBody(file, { sweepFile, rulesHash }) {
    return [
        `Config sweep of \`${file.key}\` (default ${file.default}) on \`${file.primary}\`, ${file.policy}, ${file.ticks} ticks,`,
        `16 seeds then 16 confirming seeds. Winner: ${file.winner}.`,
        '',
        ...sweepTable(file),
        '',
        `Rule: a candidate is better on \`${file.primary}\` (95% level) and worse on no other directional metric (Bonferroni`,
        'level over the judged metrics); a winner is still better on seeds 17-32. The evidence is in the sweep file',
        `\`${sweepFile}\`; the reports are the artifacts of the sweep run.`,
        '',
        `Serves the metric \`${file.primary}\` (docs/principles.md): the detector is that metric's \`eval:compare\` verdict.`,
        `The commit changes the default in js/sim/config-defaults.js, the golden world hashes and the rulesHash in`,
        `library/seasons.json (now ${rulesHash}). Other default-world pins, if CI names any, are for the reviewer to re-pin.`,
        'A second draft PR rebaselines evals/baselines/ once this merges.',
    ].join('\n');
}
