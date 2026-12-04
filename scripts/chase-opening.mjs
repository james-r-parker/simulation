// The chase-opening reading (fair-chase.md T7h): `npm run diag:chase-opening -- --seeds 1,2,3,4 --ticks 200000 [--json <file>]`.
// Runs each seed headless and prints, for the world's hunters and for the starved hunters' last 500 ticks, the chance ticks and the
// chase-opening rate by energy (over `initialEnergy`) and sprint store, then the verdicts on A2-energy, A2-store and A2-brain, pooled and per seed.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { exitCodeOf } from './lib/cli-args.mjs';
import {
    addTable,
    createTable,
    formatTable,
    verdictBrain,
    verdictEnergy,
    verdictLines,
    verdictStore,
} from './lib/chase-opening.mjs';
import { collectOpenings } from './lib/chase-opening-world.mjs';
import { parseArgs as parseStarved, readConfig } from './starved-hunters.mjs';

const USAGE =
    'usage: chase-opening --seeds <n,n,...> --ticks <n> [--config <file.json>] [--policy <name>|live] [--burn-in <ticks>] [--json <file>]';

/**
 * @param {string[]} argv command-line arguments after the script name
 * @returns {ReturnType<typeof parseStarved> & {json: string | null}} the options
 * @throws {Error} on a bad flag, or no seed or ticks
 */
export function parseArgs(argv) {
    return /** @type {any} */ (
        parseStarved(argv, {
            valueFlags: { '--json': (/** @type {any} */ v) => ['json', String(v)] },
            defaults: { json: null },
            usage: USAGE,
        })
    );
}

/**
 * Runs the reading and prints it.
 * @param {string[]} argv command-line arguments after the script name
 * @param {(line: string) => void} print where the output goes
 * @returns {{world: import('./lib/chase-opening.mjs').Table, starved: import('./lib/chase-opening.mjs').Table, verdicts: string[]}} the pooled tables and
 *   the pooled verdicts (`holds`, `refused` or `no data` for A2-energy, A2-store, A2-brain)
 */
export function runChaseOpening(argv, print) {
    const args = parseArgs(argv);
    const configOverrides = readConfig(args.config);
    const world = createTable();
    const starved = createTable();
    for (const seed of args.seeds) {
        const one = collectOpenings({
            seed,
            ticks: args.ticks,
            configOverrides,
            policy: args.policy,
            burnIn: args.burnIn,
        });
        print(`seed ${seed}:`);
        for (const line of verdictLines(one.world, one.starved)) {
            print(`  ${line}`);
        }
        addTable(world, one.world);
        addTable(starved, one.starved);
    }
    for (const line of [...formatTable('world', world), ...formatTable('starved', starved)]) {
        print(line);
    }
    print(`pooled over ${args.seeds.length} seeds from tick ${args.burnIn}:`);
    for (const line of verdictLines(world, starved)) {
        print(line);
    }
    if (args.json !== null) {
        const dump = (/** @type {any} */ t) => ({ chances: Array.from(t.chances), openings: Array.from(t.openings) });
        writeFileSync(args.json, `${JSON.stringify({ world: dump(world), starved: dump(starved) }, null, 2)}\n`);
    }
    const verdicts = [verdictEnergy(world), verdictStore(world), verdictBrain(world, starved)].map((v) => v.verdict);
    return { world, starved, verdicts };
}

/** @type {(argv: string[]) => Promise<number>} runs the script on `argv` and returns the process exit code */
export const main = (argv) => exitCodeOf(async () => runChaseOpening(argv, console.log));

/* v8 ignore start -- thin CLI entry; main is tested */
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    process.exitCode = await main(process.argv.slice(2));
}
/* v8 ignore stop */
