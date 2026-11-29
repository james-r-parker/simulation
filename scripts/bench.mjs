// Headless sim benchmark: median step and per-phase time at several population sizes (`npm run bench`).
// Two passes over one world, so the phase split cannot distort the step number: the step pass times `step` itself;
// the phase pass then calls STEP_PHASES[i].run in step's order (clearEvents first, tick incremented last, so the
// world and the event ring advance exactly as `step` advances them) and times each call.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createObserver, observerPhases } from '../js/evo/observer.js';
import { cloneWithNoisePolicy } from '../js/sim/birth-policy.js';
import { getPolicy } from '../js/evo/policies/index.js';
import { createConfig } from '../js/sim/config.js';
import { clearEvents } from '../js/sim/events.js';
import { createSimLog } from '../js/sim/log.js';
import { createRng, fork } from '../js/sim/rng.js';
import { createWorld } from '../js/sim/spawn.js';
import { STEP_PHASES, step } from '../js/sim/step.js';
import { feedPolicy } from './lib/feed-policy.mjs';
import { createMetrics } from './lib/otel.mjs';

const DEFAULT_SIZES = [100, 250, 500];
const WARMUP_TICKS = 500;
const MEASURED_TICKS = 2000;

/**
 * The defaults with merit at representative settings (fitness-and-selection T25): the merit score,
 * birth energy by merit and a lower split gate, so the `merit` row records what the merit phase and its users
 * cost.
 */
export const MERIT_ON = Object.freeze({
    meritBirthBoost: 0.25,
    splitDeliberateMin: 200,
});

/**
 * Extra rows at 500 agents, not gated by `bench-check`: a suffix and the overrides on today's defaults.
 */
export const TRACKED_VARIANTS = Object.freeze([
    { suffix: 'merit', overrides: MERIT_ON },
    { suffix: 'w7680', overrides: Object.freeze({ worldWidth: 7680, worldHeight: 4320 }) },
]);

/**
 * The extra `--policy` row at 500 agents: the same policy fed by a lean observer (lean-observer.md), so
 * `bench.observe_ms@500lean` sits beside the full observer's `bench.observe_ms@500`.
 */
export const LEAN_VARIANT = Object.freeze({ suffix: 'lean', overrides: Object.freeze({}), lean: true });

const TRACKED_SIZE = 500;

const USAGE = 'usage: bench [--json] [--sizes=100,250,500] [--policy <name>] [--config <file.json>]';

/**
 * @param {string} arg a `--sizes=...` argument
 * @returns {number[]} the sizes
 * @throws {Error} when any size is not a positive integer
 */
function parseSizes(arg) {
    const sizes = arg
        .slice('--sizes='.length)
        .split(',')
        .map((part) => Number(part));
    if (sizes.length === 0 || sizes.some((n) => !Number.isInteger(n) || n < 1)) {
        throw new Error(`--sizes must be comma-separated positive integers, got: ${arg}`);
    }
    return sizes;
}

/**
 * @param {string | undefined} name the policy name given to `--policy`
 * @returns {string} the name
 * @throws {Error} when it is missing or not a registered policy (the `getPolicy` error, plus usage)
 */
function parsePolicy(name) {
    if (name === undefined || name === '') {
        throw new Error(`--policy needs a policy name\n${USAGE}`);
    }
    try {
        getPolicy(name);
    } catch (error) {
        throw new Error(`${error instanceof Error ? error.message : error}\n${USAGE}`, { cause: error });
    }
    return name;
}

/**
 * @param {string | undefined} path the path given to `--config`
 * @returns {string} the path
 * @throws {Error} when it is missing
 */
function parseConfigPath(path) {
    if (path === undefined || path === '') {
        throw new Error(`--config needs a JSON file of config overrides\n${USAGE}`);
    }
    return path;
}

/**
 * @param {string | undefined} path a `--config` file, or undefined
 * @returns {Record<string, any>} its config overrides (empty without a file)
 * @throws {Error} when the file is not a JSON object
 */
export function loadOverrides(path) {
    if (path === undefined) {
        return {};
    }
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`--config ${path} must hold a JSON object of config overrides`);
    }
    return parsed;
}

/**
 * @param {string[]} argv command-line arguments after the script name
 * @returns {{sizes: number[], json: boolean, policy?: string, config?: string}} parsed options; `policy` is set only with
 *   `--policy` and `config` (a JSON file of config overrides on today's defaults) only with `--config`
 */
export function parseArgs(argv) {
    /** @type {{sizes: number[], json: boolean, policy?: string, config?: string}} */
    const opts = { sizes: DEFAULT_SIZES, json: false };
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--json') {
            opts.json = true;
        } else if (arg.startsWith('--sizes=')) {
            opts.sizes = parseSizes(arg);
        } else if (arg === '--policy') {
            opts.policy = parsePolicy(argv[++i]);
        } else if (arg.startsWith('--policy=')) {
            opts.policy = parsePolicy(arg.slice('--policy='.length));
        } else if (arg === '--config' || arg.startsWith('--config=')) {
            opts.config = parseConfigPath(arg === '--config' ? argv[++i] : arg.slice('--config='.length));
        } else {
            throw new Error(
                `unknown argument: ${arg} (expected --json, --sizes=100,250,500, --policy <name> or --config <file.json>)`,
            );
        }
    }
    return opts;
}

/**
 * @param {ArrayLike<number>} values at least one number
 * @returns {number} the median (mean of the middle two for an even count)
 */
export function median(values) {
    if (values.length === 0) {
        throw new Error('median needs at least one value');
    }
    const sorted = Array.from(values).sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * @param {number} ms milliseconds
 * @returns {number} the value rounded to 4 decimals
 */
export function round4(ms) {
    return Math.round(ms * 1e4) / 1e4;
}

/**
 * @param {number} size population size
 * @param {number} stepMs median step time
 * @param {Record<string, number>} phaseMs median time per phase name
 * @param {string} [suffix] appended to the size in each key, for a tracked variant
 * @returns {Record<string, number>} the flat metric object
 */
export function formatMetrics(size, stepMs, phaseMs, suffix = '') {
    /** @type {Record<string, number>} */
    const metrics = { [`bench.step_ms@${size}${suffix}`]: round4(stepMs) };
    for (const [name, ms] of Object.entries(phaseMs)) {
        metrics[`bench.phase_ms.${name}@${size}${suffix}`] = round4(ms);
    }
    return metrics;
}

/**
 * @param {Record<string, number>} metrics flat metric object
 * @returns {string} one `key value` line per metric
 */
export function formatLines(metrics) {
    return Object.entries(metrics)
        .map(([key, value]) => `${key} ${value}`)
        .join('\n');
}

/**
 * Builds what the bench steps: the reference policy, or the named policy fed by an eval observer exactly as
 * `scripts/eval-worker.mjs` feeds it (observe, event hooks, `afterStep`), so a policy that learns from the run
 * (`map-elites-v1`) does its archive work inside the timed tick.
 * @param {Record<string, any>} config the world config
 * @param {string | undefined} name a registered policy name, or undefined for the reference policy
 * @param {boolean} [lean] feed the policy a lean observer, as the app's worker does
 * @returns {{brain: any, advance: (world: Record<string, any>) => number, observe: (world: Record<string, any>) => void,
 *   policy?: Record<string, any>}} the brain, one tick (it returns the ms `feedPolicy` took, 0 without a policy), the
 *   feed for the freshly created world, and the policy
 */
export function createSubject(config, name, lean = false) {
    if (name === undefined) {
        const brain = cloneWithNoisePolicy();
        return {
            brain,
            advance: (world) => {
                step(world, brain);
                return 0;
            },
            observe: () => {},
        };
    }
    const log = createSimLog(() => {}, { level: 'error' });
    const observer = createObserver(config, fork(createRng(config.seed), 'eval'), { lean });
    const policy = getPolicy(name).create({ config, log, observer });
    const phases = observerPhases(observer);
    const run = { policy, observer };
    return {
        brain: policy.brain,
        policy,
        advance(world) {
            step(world, policy.brain, phases);
            const start = performance.now();
            feedPolicy(run, world);
            return performance.now() - start;
        },
        observe: (world) => feedPolicy(run, world),
    };
}

/**
 * Times each `STEP_PHASES` phase on its own over `MEASURED_TICKS` ticks, advancing the world as `step` does.
 * @param {Record<string, any>} world a warmed-up world
 * @param {any} brain the policy's brain
 * @returns {Record<string, number>} the median ms per phase name
 */
function phaseMedians(world, brain) {
    const phaseTimes = STEP_PHASES.map(() => new Float64Array(MEASURED_TICKS));
    for (let i = 0; i < MEASURED_TICKS; i++) {
        clearEvents(world.events);
        for (let p = 0; p < STEP_PHASES.length; p++) {
            const start = performance.now();
            STEP_PHASES[p].run(world, brain);
            phaseTimes[p][i] = performance.now() - start;
        }
        world.tick += 1;
    }
    /** @type {Record<string, number>} */
    const phaseMs = {};
    STEP_PHASES.forEach(({ name }, p) => {
        phaseMs[name] = median(phaseTimes[p]);
    });
    return phaseMs;
}

/**
 * The bench world's config: today's defaults, the overrides, and the population held at `size`. The floor is an
 * extinction guard (it refills to `minAgents` only under `floorTrigger`), so the trigger is set to `size` too; without
 * it the world shrinks over the measured ticks and a base and head with different death rates time different worlds.
 * @param {number} size population size
 * @param {Record<string, any>} [overrides] overrides on today's defaults
 * @returns {Record<string, any>} the config
 */
export function benchConfig(size, overrides = {}) {
    return createConfig({ ...overrides, initialAgents: size, minAgents: size, maxAgents: size, floorTrigger: size });
}

/**
 * @param {number} size population size, held fixed by `benchConfig`
 * @param {string} [policyName] a registered policy to bench with its hooks; the reference policy when omitted
 * @param {{suffix?: string, overrides?: Record<string, any>, lean?: boolean}} [variant] a tracked variant: the key
 *   suffix, the overrides on today's defaults and whether the observer is lean; the defaults alone when omitted. A
 *   policy run adds `bench.observe_ms@<n>`, the median `feedPolicy` time per tick
 * @param {Record<string, any>} [overrides] overrides under every row, the variant's on top (`--config`)
 * @returns {Record<string, number>} the metrics for that size
 */
export function benchSize(size, policyName, variant, overrides = {}) {
    const config = benchConfig(size, { ...overrides, ...variant?.overrides });
    const { brain, advance, observe } = createSubject(config, policyName, variant?.lean === true);
    const world = createWorld(config, brain);
    observe(world);
    for (let i = 0; i < WARMUP_TICKS; i++) {
        advance(world);
    }
    const stepTimes = new Float64Array(MEASURED_TICKS);
    const observeTimes = new Float64Array(MEASURED_TICKS);
    for (let i = 0; i < MEASURED_TICKS; i++) {
        const start = performance.now();
        observeTimes[i] = advance(world);
        stepTimes[i] = performance.now() - start;
    }
    const phaseMs = phaseMedians(world, brain);
    const metrics = formatMetrics(size, median(stepTimes), phaseMs, variant?.suffix);
    if (policyName !== undefined) {
        metrics[`bench.observe_ms@${size}${variant?.suffix ?? ''}`] = round4(median(observeTimes));
    }
    return metrics;
}

/**
 * Records each size's step and phase medians as `sim.step_ms` (attributes `phase`, `agents`) when metrics are enabled.
 * @param {import('./lib/otel.mjs').Metrics} metrics the recorder
 * @param {Record<string, number>} all the flat metric object from `formatMetrics`
 * @returns {void}
 */
export function recordMetrics(metrics, all) {
    if (!metrics.enabled) {
        return;
    }
    for (const [key, value] of Object.entries(all)) {
        const match = /^bench\.(?:step_ms|phase_ms\.(.+))@(\d+)$/.exec(key);
        if (match !== null) {
            metrics.record('sim.step_ms', value, { phase: match[1] ?? 'step', agents: Number(match[2]) });
        }
    }
}

/**
 * @param {string[]} argv command-line arguments after the script name
 * @param {{trackedSize?: number}} [options] the size whose row also runs the tracked variants (tests pass a small one)
 * @returns {Promise<void>}
 */
export async function main(argv, { trackedSize = TRACKED_SIZE } = {}) {
    const { sizes, json, policy, config } = parseArgs(argv);
    const overrides = loadOverrides(config);
    /** @type {Record<string, number>} */
    const all = {};
    for (const size of sizes) {
        Object.assign(all, benchSize(size, policy, undefined, overrides));
        if (size === trackedSize) {
            for (const variant of policy === undefined ? TRACKED_VARIANTS : [...TRACKED_VARIANTS, LEAN_VARIANT]) {
                Object.assign(all, benchSize(size, policy, variant, overrides));
            }
        }
    }
    if (json) {
        console.log(JSON.stringify(policy === undefined ? all : { policy, ...all }, null, 2));
    } else {
        console.log(policy === undefined ? formatLines(all) : `policy ${policy}\n${formatLines(all)}`);
    }
    const metrics = await createMetrics();
    recordMetrics(metrics, all);
    await metrics.shutdown();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    await main(process.argv.slice(2));
}
