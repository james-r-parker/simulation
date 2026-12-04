// The `gh` side of `npm run retro` (docs/designs/improvement-loop.md, Phase 3): the last `check` runs' `gates`
// artifacts and the merged pull requests with the phases they mark built. Every process arrives in `deps`, so a test runs
// it against fakes and never reaches the network.
import { builtPhases } from './retro.mjs';

/** How many `check` runs and merged pull requests a retro reads. */
export const WINDOW = 50;

/**
 * @typedef {object} CollectDeps
 * @property {(args: string[]) => string} gh runs `gh`, returns stdout, throws on failure
 * @property {() => string} tempDir a fresh empty directory
 * @property {(path: string) => string} readFile a text file
 */

/**
 * @param {CollectDeps} deps the side effects
 * @returns {{runId: string, gates: import('./retro.mjs').GateRow[] | null}[]} the newest completed `check` runs, each
 *   with its `gates` artifact's rows, or null when the artifact is missing or expired
 */
export function collectRuns(deps) {
    const listed = JSON.parse(
        deps.gh([
            'run',
            'list',
            '--workflow',
            'check.yml',
            '--status',
            'completed',
            '--limit',
            String(WINDOW),
            '--json',
            'databaseId',
        ]),
    );
    return listed.map((/** @type {{databaseId: number}} */ run) => {
        const runId = String(run.databaseId);
        try {
            const dir = deps.tempDir();
            deps.gh(['run', 'download', runId, '--name', 'gates', '--dir', dir]);
            return { runId, gates: JSON.parse(deps.readFile(`${dir}/gates.json`)).gates };
        } catch {
            return { runId, gates: null };
        }
    });
}

/**
 * @param {CollectDeps} deps the side effects
 * @returns {import('./retro.mjs').PrRecord[]} the newest merged pull requests; the diff of one that changes a design doc
 *   is read for the phases it marks `(built)`
 */
export function collectPrs(deps) {
    const listed = JSON.parse(
        deps.gh(['pr', 'list', '--state', 'merged', '--limit', String(WINDOW), '--json', 'number,body,files']),
    );
    return listed.map((/** @type {{number: number, body: string, files: {path: string}[]}} */ pr) => {
        const touchesDesign = pr.files.some((f) => /^docs\/designs\/[^/]+\.md$/.test(f.path));
        const built = touchesDesign ? builtPhases(deps.gh(['pr', 'diff', String(pr.number)])) : [];
        return { number: pr.number, body: pr.body ?? '', built };
    });
}
