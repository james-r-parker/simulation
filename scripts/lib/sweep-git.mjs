// The git and `gh` side of `npm run sweep -- --propose` (docs/designs/improvement-loop.md, Phase 2). Everything it
// touches arrives in `deps`, so a test runs it against fakes and never reaches git or the network. It builds the
// proposal in a temporary worktree cut from `origin/main` and pushes only the new `chore/sweep-<key>-<date>` branch.
import { branchName, editDefault, nextSeasons, pinGolden, proposalBody, proposalTitle } from './sweep-propose.mjs';
import { sweepPath } from './sweep.mjs';

/**
 * @typedef {object} ProposeDeps
 * @property {(args: string[], cwd?: string) => string} git runs git (in `cwd`), returns stdout, throws on failure
 * @property {(args: string[]) => string} gh runs `gh`, returns stdout, throws on failure
 * @property {(root: string) => {rulesHash: string, cases: string[], shortCases: string[]}} pin the rules hash and golden
 *   world hashes of the tree at `root` (runs them in a fresh process: modules are cached)
 * @property {{read: (path: string) => string, write: (path: string, text: string) => void}} fs text files
 * @property {() => string} tempDir a fresh directory path for the worktree
 * @property {string} today `YYYY-MM-DD`
 * @property {(line: string) => void} print progress
 */

/**
 * Writes the proposal's files into the worktree at `dir`.
 * @param {Record<string, any>} file the sweep file
 * @param {{dir: string, deps: ProposeDeps}} where the worktree and the deps
 * @returns {string} the new rules hash
 */
function writeChange(file, { dir, deps }) {
    const { fs } = deps;
    const defaults = `${dir}/js/sim/config-defaults.js`;
    fs.write(defaults, editDefault(fs.read(defaults), { key: file.key, from: file.default, to: file.winner }));
    const pins = deps.pin(dir);
    fs.write(`${dir}/test/sim/golden.json`, pinGolden(fs.read(`${dir}/test/sim/golden.json`), pins));
    const tags = deps.git(['tag', '--list'], dir).split('\n').filter(Boolean);
    const seasons = `${dir}/library/seasons.json`;
    fs.write(seasons, nextSeasons(fs.read(seasons), { rulesHash: pins.rulesHash, tags, today: deps.today }));
    fs.write(`${dir}/${sweepPath(file.key, file.date)}`, `${JSON.stringify(file, null, 2)}\n`);
    return pins.rulesHash;
}

/**
 * Opens the draft PR for a sweep's winner: one commit on a new branch from `origin/main`.
 * @param {Record<string, any>} file the sweep file
 * @param {ProposeDeps} deps the side effects
 * @returns {{proposed: boolean, url?: string, branch?: string}} what happened; `proposed` is false when nothing won
 */
export function propose(file, deps) {
    if (file.winner === null || file.winner === undefined) {
        deps.print(`sweep: no winner for ${file.key}; nothing to propose`);
        return { proposed: false };
    }
    const branch = branchName(file.key, deps.today);
    const dir = deps.tempDir();
    deps.git(['fetch', 'origin', 'main']);
    deps.git(['worktree', 'add', '-b', branch, dir, 'origin/main']);
    try {
        const rulesHash = writeChange(file, { dir, deps });
        const title = proposalTitle(file);
        const body = proposalBody(file, { sweepFile: sweepPath(file.key, file.date), rulesHash });
        deps.git(['add', '-A'], dir);
        deps.git(['commit', '-m', title, '-m', body], dir);
        deps.git(['push', '-u', 'origin', branch], dir);
        const url = deps.gh([
            'pr',
            'create',
            '--draft',
            '--base',
            'main',
            '--head',
            branch,
            '--title',
            title,
            '--body',
            body,
        ]);
        deps.print(`opened ${url.trim()}`);
        return { proposed: true, url: url.trim(), branch };
    } finally {
        deps.git(['worktree', 'remove', '--force', dir]);
    }
}
