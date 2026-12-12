// The exposure report of the social effects (docs/designs/status-effects.md, "Exposure and interaction checks"):
// `node scripts/effect-exposure.mjs --seeds 1,2,3,4 --ticks 200000 [--json <file>]`. Runs each seed headless with the reducer of
// js/evo/effect-exposure.js attached, and prints how many calls reach a hunter, what they raise, whether the rallied hunter
// bites, and what the pack budget says a rally is worth. A diagnostic, never fitness; it tunes nothing.
import { writeFileSync } from 'node:fs';
import { isMainThread } from 'node:worker_threads';
import { arenaConfig } from '../js/evo/chase-arena.js';
import {
    attachExposure,
    createExposure,
    readExposure,
    signedPack,
    stepExposure,
    weakLink,
} from '../js/evo/effect-exposure.js';
import { MODEL_DEFAULTS } from '../js/evo/role-budget-model.js';
import { budgetPack } from '../js/evo/role-budget-pack.js';
import { exitCodeOf, intFlag, runMain } from './lib/cli-args.mjs';
import { runHeadless } from './lib/starved-hunters-world.mjs';
import { runPool, serveTasks } from './lib/worker-pool.mjs';
import { parseArgs, readConfig } from './starved-hunters.mjs';

export const USAGE =
    'usage: effect-exposure --seeds <n,n,...> --ticks <n> [--json <file>] [--config <file.json>] [--policy <name>|live] [--burn-in <ticks>] [--workers <n>]';

/** @typedef {ReturnType<typeof readExposure>} Reading */

/**
 * @typedef {object} ExposureTask
 * @property {number} seed the world seed
 * @property {number} ticks the ticks to run
 * @property {number} burnIn the first tick counted
 * @property {Record<string, any>} configOverrides config overrides
 * @property {string} [policy] a policy name, the live one by default
 */

/**
 * Says on stderr that a reading is short, as one JSON line.
 * @param {Record<string, any>} event an `effects.overflow` event
 * @returns {void}
 */
export function warnOverflow(event) {
    console.error(JSON.stringify(event));
}

/**
 * Runs one seed with the reducer attached.
 * @param {ExposureTask} task the run
 * @returns {Reading} its counts
 */
export function exposeSeed({ burnIn, ...run }) {
    const exposure = createExposure({
        seed: run.seed,
        from: burnIn,
        emit: warnOverflow,
    });
    let attached = false;
    runHeadless(run, () => (world) => {
        if (attached) {
            stepExposure(exposure, world);
            return;
        }
        attachExposure(exposure, world); // the first call is the world as created, before any step
        attached = true;
    });
    return readExposure(exposure);
}

/**
 * @param {any} a a number, or an object of them at any depth
 * @param {any} b the same shape
 * @returns {any} the sums, field by field
 */
function add(a, b) {
    return typeof a === 'number' ? a + b : Object.fromEntries(Object.keys(a).map((key) => [key, add(a[key], b[key])]));
}

/**
 * @param {readonly Reading[]} seeds the readings
 * @returns {{valid: boolean, bodyTicks: number, calls: Reading['calls'], episodes: Reading['episodes'], effects: Reading['effects']}}
 *   their sums, valid when every one is
 */
export function poolReadings(seeds) {
    const parts = seeds.map(({ bodyTicks, calls, episodes, effects }) => ({ bodyTicks, calls, episodes, effects }));
    return { valid: seeds.every((seed) => seed.valid), ...parts.reduce(add) };
}

/** @param {number} part @param {number} whole @returns {string} the share, or `-` with nothing to divide by */
const share = (part, whole) => (whole === 0 ? '-' : (part / whole).toFixed(4));

/**
 * @param {'hunt' | 'alarm'} kind the call
 * @param {import('../js/evo/effect-exposure.js').CallCounts} c its counts
 * @returns {string[]} its lines
 */
function callLines(kind, c) {
    return [
        `${kind} calls ${c.calls}: ${c.listens} caller-hearer-ticks in range (${c.repeats} repeat cell visits left out)`,
        `  as a call starts: in range ${c.inRange}, loud enough ${c.loud}, eligible ${c.eligible}, applied ${c.applied}, capped ${c.capped}${c.off > 0 ? `, not judged ${c.off} (call effects off)` : ''}`,
    ];
}

/**
 * @param {ReturnType<typeof poolReadings>} pool the summed counts
 * @param {{margin: number, energy: number}} pack the signed pack budget
 * @returns {string[]} the report
 */
export function formatExposure({ valid, calls, episodes: e, effects, bodyTicks }, pack) {
    const resolved = e.gained + e.noGain;
    return [
        ...callLines('hunt', calls.hunt),
        ...callLines('alarm', calls.alarm),
        `rally episodes ${e.arrivals} (${e.stacks} stacks): gained ${e.gained}, no gain ${e.noGain}, died ${e.died}, slot replaced ${e.replaced}, open at end ${e.open}, dropped ${e.dropped}`,
        `  episodes with a bite gain, of those with or without one: ${share(e.gained, resolved)}${resolved === 0 ? ' (no verdict: none resolved)' : ''}`,
        `body-ticks ${bodyTicks}: with a stack / where the effect changes a lane or closes a gate`,
        ...Object.entries(effects).map(
            ([name, t]) =>
                `  ${name.padEnd(10)} ${t.stackTicks} (${share(t.stackTicks, bodyTicks)}) / ${t.changedTicks} (${share(t.changedTicks, bodyTicks)})`,
        ),
        `pack budget: rallied less lone margin ${pack.margin.toFixed(1)} px, extra chase energy ${pack.energy.toFixed(1)}`,
        `weak link: ${weakLink({ calls, effects }, pack.margin)}`,
        ...(valid ? [] : ['INVALID: episodes were dropped at capacity (effects.overflow), so these counts are short']),
    ];
}

/**
 * @param {ExposureTask[]} tasks the seeds to run
 * @param {number} workers the worker threads, 1 to run them here
 * @returns {Promise<Reading[]>} their readings, in order
 */
function runTasks(tasks, workers) {
    return workers === 1
        ? Promise.resolve(tasks.map(exposeSeed))
        : runPool(tasks, { workerUrl: new URL(import.meta.url), workers });
}

/**
 * Runs the report and prints it.
 * @param {string[]} argv command-line arguments after the script name
 * @param {(line: string) => void} print where the output goes
 * @returns {Promise<Record<string, any>>} the report `--json` writes
 * @throws {Error} on a bad flag, or ticks that end before the first one counted
 */
export async function runExposure(argv, print) {
    const args = /** @type {any} */ (
        parseArgs(argv, {
            valueFlags: {
                '--json': (/** @type {any} */ v) => ['json', String(v)],
                '--workers': intFlag('workers', 1, USAGE),
            },
            defaults: { json: null, workers: 1 },
            usage: USAGE,
        })
    );
    const { ticks, burnIn, policy, json, workers } = args;
    if (ticks <= burnIn) {
        throw new Error(`--ticks ${ticks} ends before --burn-in ${burnIn}, so nothing is counted\n${USAGE}`);
    }
    const configOverrides = readConfig(args.config);
    const tasks = args.seeds.map((/** @type {number} */ seed) => ({ seed, ticks, burnIn, configOverrides, policy }));
    const seeds = await runTasks(tasks, workers);
    const pack = signedPack(budgetPack(arenaConfig(configOverrides), MODEL_DEFAULTS));
    const pool = poolReadings(seeds);
    print(`effect exposure: seeds ${args.seeds.join(', ')}, ticks ${burnIn} to ${ticks}`);
    formatExposure(pool, pack).forEach((line) => print(line));
    const report = { ticks, burnIn, configOverrides, pool, pack, weakLink: weakLink(pool, pack.margin), seeds };
    if (json !== null) {
        writeFileSync(json, `${JSON.stringify(report, null, 2)}\n`);
    }
    return report;
}

/** @type {(argv: string[]) => Promise<number>} runs the script on `argv` and returns the process exit code */
export const main = (argv) => exitCodeOf(() => runExposure(argv, console.log));

/* v8 ignore start -- thin CLI and worker entry; main and exposeSeed are tested */
if (isMainThread) {
    await runMain(import.meta.url, () => main(process.argv.slice(2)));
} else {
    serveTasks(exposeSeed);
}
/* v8 ignore stop */
