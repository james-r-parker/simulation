// The starved-hunter diagnostic (fair-chase.md T7f): `npm run diag:starved-hunters -- --seeds 1,2,3,4 --ticks 200000 [--config <file>]`.
// Runs each seed headless and, for every hunter that starves, reads its last 500 ticks (prey on its rays, chases and how they ended,
// the nearest carcass and whether it was in view), then prints a row per hunter, the summary and the verdicts on theories A and B.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BURN_IN_TICKS } from '../js/sim/burn-in.js';
import { exitCodeOf, intValue, parseFlags } from './lib/cli-args.mjs';
import { resolvePolicyFlag } from './lib/run-config.mjs';
import { formatRows, summarize, verdictA, verdictB } from './lib/starved-hunters.mjs';
import { collectStarved } from './lib/starved-hunters-world.mjs';

export const USAGE =
    'usage: starved-hunters --seeds <n,n,...> --ticks <n> [--config <file.json>] [--policy <name>|live] [--burn-in <ticks>]\n  --config reads config overrides from a JSON file, or the `config` of an eval report';

/**
 * @param {string | undefined} value a comma-separated list of seeds
 * @param {string} flag the flag
 * @returns {number[]} the seeds
 */
export function seedList(value, flag) {
    return String(value)
        .split(',')
        .map((text) => intValue(flag, text, 0, USAGE));
}

/**
 * @param {string[]} argv command-line arguments after the script name
 * @param {{valueFlags?: Record<string, any>, defaults?: Record<string, any>, usage?: string}} [extra] flags and defaults a sibling
 *   script adds (`chase-opening.mjs`), and its usage text
 * @returns {{seeds: number[], ticks: number, config: string | null, policy: string | undefined, burnIn: number}} the options
 * @throws {Error} on a bad flag, or no seed or ticks
 */
export function parseArgs(argv, { valueFlags = {}, defaults = {}, usage = USAGE } = {}) {
    const opts = /** @type {any} */ (
        parseFlags(argv, {
            valueFlags: {
                '--seeds': (v, f) => ['seeds', seedList(v, f)],
                '--seed': (v, f) => ['seeds', seedList(v, f)],
                '--ticks': (v, f) => ['ticks', intValue(f, v, 1, USAGE)],
                '--burn-in': (v, f) => ['burnIn', intValue(f, v, 0, USAGE)],
                '--config': (v) => ['config', String(v)],
                '--policy': (v) => ['policy', resolvePolicyFlag(v, USAGE)],
                ...valueFlags,
            },
            defaults: { seeds: [], ticks: -1, config: null, policy: undefined, burnIn: BURN_IN_TICKS, ...defaults },
            usage,
        })
    );
    if (opts.seeds.length === 0 || opts.ticks < 1) {
        throw new Error(`--seeds and --ticks are required\n${usage}`);
    }
    return opts;
}

/**
 * @param {string | null} file a config file, or an eval report holding a `config`
 * @returns {Record<string, any>} the overrides
 */
export function readConfig(file) {
    if (file === null) {
        return {};
    }
    const json = JSON.parse(readFileSync(file, 'utf8'));
    return json.config ?? json;
}

/**
 * Runs the diagnostic and prints it.
 * @param {string[]} argv command-line arguments after the script name
 * @param {(line: string) => void} print where the output goes
 * @returns {{rows: import('./lib/starved-hunters.mjs').HunterRow[], a: string, b: string}} the rows and the two verdicts
 */
export function runStarvedHunters(argv, print) {
    const args = parseArgs(argv);
    const configOverrides = readConfig(args.config);
    const rows = [];
    for (const seed of args.seeds) {
        const found = collectStarved({
            seed,
            ticks: args.ticks,
            configOverrides,
            policy: args.policy,
            burnIn: args.burnIn,
        });
        print(`seed ${seed}: ${found.length} hunters starved from tick ${args.burnIn}`);
        rows.push(...found);
    }
    for (const line of formatRows(rows)) {
        print(line);
    }
    const summary = summarize(rows);
    print(
        `summary: ${summary.hunters} starved hunters; prey in view ${summary.preyShare.toFixed(2)} of ticks; ${summary.chasesPerHunter.toFixed(2)} chases a hunter, ${summary.lostShare.toFixed(2)} lost; ${summary.nearCarcass} had a carcass within 600 px, ${summary.blindToCarcass} never in view`,
    );
    const a = verdictA(summary);
    const b = verdictB(summary);
    print(a.line);
    print(b.line);
    return { rows, a: a.verdict, b: b.verdict };
}

/** @type {(argv: string[]) => Promise<number>} runs the script on `argv` and returns the process exit code */
export const main = (argv) => exitCodeOf(async () => runStarvedHunters(argv, console.log));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    process.exitCode = await main(process.argv.slice(2));
}

/**
 * Parses the command line of a sibling diagnostic that also takes `--json <file>`.
 * @param {string[]} argv command-line arguments after the script name
 * @param {string} usage the sibling's usage text
 * @returns {ReturnType<typeof parseArgs> & {json: string | null}} the options
 * @throws {Error} on a bad flag, or no seed or ticks
 */
export function parseJsonArgs(argv, usage) {
    return /** @type {any} */ (
        parseArgs(argv, {
            valueFlags: { '--json': (/** @type {any} */ v) => ['json', String(v)] },
            defaults: { json: null },
            usage,
        })
    );
}
