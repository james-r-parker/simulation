#!/usr/bin/env node
// Builds evals/dashboard/data.json (docs/designs/improvement-loop.md, Phase 3) from the nightly history, the ledger and
// the retros. `npm run dashboard` then serves evals/dashboard/.
// Usage: node scripts/dashboard-data.mjs [history.jsonl] [--out <file>] [--root <dir>]
//        without a history file it reads origin/eval-history:evals/history.jsonl through `git show`
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDashboard } from './lib/dashboard.mjs';
import { parseHistory } from './lib/history.mjs';
import { readJsonNamed } from './lib/read-json.mjs';
import { readLedger } from './lib/ledger.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const USAGE = 'usage: dashboard-data [history.jsonl] [--out <file>] [--root <dir>]';
const HISTORY_REF = 'origin/eval-history:evals/history.jsonl';

/**
 * @param {string[]} argv the arguments after the script
 * @returns {{history: string | null, out: string | null, root: string}} the options
 * @throws {Error} on an unknown flag or a missing value
 */
export function parseArgs(argv) {
    const out = { history: /** @type {string | null} */ (null), out: /** @type {string | null} */ (null), root: ROOT };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if ((arg === '--out' || arg === '--root') && argv[i + 1] !== undefined) {
            out[arg === '--out' ? 'out' : 'root'] = /** @type {string} */ (argv[(i += 1)]);
        } else if (!arg.startsWith('--') && out.history === null) {
            out.history = arg;
        } else {
            throw new Error(`dashboard-data: unknown or incomplete argument ${arg}\n${USAGE}`);
        }
    }
    return out;
}

/* v8 ignore start -- the real git processes; `main` is tested against fakes */
/**
 * @param {string[]} args git arguments
 * @param {string} cwd where it runs
 * @returns {string} stdout
 * @throws {Error} when git fails
 */
function realGit(args, cwd) {
    const done = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
    if (done.status !== 0) {
        throw new Error(`dashboard-data: git ${args.join(' ')} failed: ${done.stderr || done.error?.message}`);
    }
    return done.stdout;
}
/* v8 ignore stop */

/**
 * @typedef {Partial<{git: (args: string[], cwd: string) => string, today: string, print: (line: string) => void}>} Given
 */

/**
 * @param {string[]} argv the arguments
 * @param {Given} [given] git, the date and the output (default: real)
 * @returns {number} the exit code
 */
export function main(argv, given = {}) {
    const opts = parseArgs(argv);
    const git = given.git ?? realGit;
    const print = given.print ?? ((/** @type {string} */ line) => console.log(line));
    const source = opts.history ?? HISTORY_REF;
    const text = opts.history === null ? git(['show', HISTORY_REF], opts.root) : readFileSync(opts.history, 'utf8');
    let mergeLog = '';
    try {
        mergeLog = git(['log', 'origin/main', '--first-parent', '--format=%cs%x09%h%x09%s', '-n', '400'], opts.root);
    } catch {
        print('no origin/main to read merges from; the page shows none');
    }
    const retroDir = join(opts.root, 'evals', 'retros');
    const retros = existsSync(retroDir)
        ? readdirSync(retroDir)
              .filter((n) => /^R\d+\.json$/.test(n))
              .map((n) => readJsonNamed(join(retroDir, n)))
        : [];
    const lines = parseHistory(text);
    const ledger = readLedger(opts.root);
    const data = buildDashboard({
        lines,
        ledger,
        retros,
        mergeLog,
        generated: given.today ?? new Date().toISOString().slice(0, 10),
    });
    const path = opts.out ?? join(opts.root, 'evals', 'dashboard', 'data.json');
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(data)}\n`);
    print(
        `read ${source} (${lines.length} lines), ${ledger.length} ledger entries, ${retros.length} retros; ` +
            `${Object.keys(data.metrics).length} metrics in ${data.segments.length} segments, ` +
            `${data.merges.length} merges; wrote ${path}`,
    );
    return 0;
}

/* v8 ignore start -- thin entrypoint; `main` is tested */
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    try {
        process.exitCode = main(process.argv.slice(2));
    } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
    }
}
/* v8 ignore stop */
