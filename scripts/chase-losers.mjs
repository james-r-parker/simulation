// The chase-losers reading (fair-chase.md T7i): `npm run diag:chase-losers -- --seeds 1,2,3,4 --ticks 200000 [--json <file>]`.
// Runs each seed headless and compares the chases of hunters that starve with those of hunters that reach `juvenileTicks` alive, by the
// hunter's age at the opening, then prints the verdicts on A3-catch and A3-exposure at the bars written in the doc, per seed and pooled.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { exitCodeOf } from './lib/cli-args.mjs';
import {
    addReading,
    createReading,
    formatExposure,
    formatGroup,
    verdictCatch,
    verdictExposure,
} from './lib/chase-losers.mjs';
import { collectLosers } from './lib/chase-losers-world.mjs';
import { parseJsonArgs, readConfig } from './starved-hunters.mjs';

const USAGE =
    'usage: chase-losers --seeds <n,n,...> --ticks <n> [--config <file.json>] [--policy <name>|live] [--burn-in <ticks>] [--json <file>]';

/**
 * @param {string[]} argv command-line arguments after the script name
 * @returns {ReturnType<typeof parseJsonArgs>} the options
 * @throws {Error} on a bad flag, or no seed or ticks
 */
export function parseArgs(argv) {
    return parseJsonArgs(argv, USAGE);
}

const dump = (/** @type {Record<string, Float64Array>} */ g) =>
    Object.fromEntries(Object.entries(g).map(([k, v]) => [k, Array.from(v)]));

/**
 * Runs the reading and prints it.
 * @param {string[]} argv command-line arguments after the script name
 * @param {(line: string) => void} print where the output goes
 * @returns {{starved: import('./lib/chase-losers.mjs').Group, lived: import('./lib/chase-losers.mjs').Group, verdicts: string[]}}
 *   the pooled groups and the pooled verdicts (`holds`, `refused` or `no data` for A3-catch, A3-exposure)
 */
export function runChaseLosers(argv, print) {
    const args = parseArgs(argv);
    const configOverrides = readConfig(args.config);
    const pool = createReading();
    let holding = 0;
    for (const seed of args.seeds) {
        const one = collectLosers({
            seed,
            ticks: args.ticks,
            configOverrides,
            policy: args.policy,
            burnIn: args.burnIn,
        });
        const catches = verdictCatch(one.starved, one.lived);
        holding += Number(catches.verdict === 'holds');
        print(`seed ${seed}: ${one.lives.starved} starved lives, ${one.lives.lived} lived`);
        print(`  ${catches.line}`);
        print(`  ${verdictExposure(one.starvedExposure, one.worldExposure).line}`);
        addReading(pool, one);
    }
    const catches = verdictCatch(pool.starved, pool.lived, { holding, seeds: args.seeds.length });
    const exposure = verdictExposure(pool.starvedExposure, pool.worldExposure);
    for (const line of [
        ...formatGroup('starved', pool.starved),
        ...formatGroup('lived', pool.lived),
        formatExposure('starved last 500 ticks', pool.starvedExposure),
        formatExposure('world', pool.worldExposure),
    ]) {
        print(line);
    }
    print(
        `pooled over ${args.seeds.length} seeds from tick ${args.burnIn}: ${pool.lives.starved} starved lives, ${pool.lives.lived} lived`,
    );
    print(catches.line);
    print(exposure.line);
    if (args.json !== null) {
        const out = {
            lives: pool.lives,
            starved: dump(pool.starved),
            lived: dump(pool.lived),
            starvedExposure: pool.starvedExposure,
            worldExposure: pool.worldExposure,
        };
        writeFileSync(args.json, `${JSON.stringify(out, null, 2)}\n`);
    }
    return { starved: pool.starved, lived: pool.lived, verdicts: [catches.verdict, exposure.verdict] };
}

/** @type {(argv: string[]) => Promise<number>} runs the script on `argv` and returns the process exit code */
export const main = (argv) => exitCodeOf(async () => runChaseLosers(argv, console.log));

/* v8 ignore start -- thin CLI entry; main is tested */
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    process.exitCode = await main(process.argv.slice(2));
}
/* v8 ignore stop */
