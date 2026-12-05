// The chase-losers reading's pure core (fair-chase.md, "T7i prediction and detector"): do the hunters that starve lose more of their
// chases than hunters of the same age that go on to live? Chases are binned by the hunter's age at the opening, per group (starved,
// lived). No world, no RNG: `chase-losers-world.mjs` feeds it from a running world, tests by hand.

import { CHASE_OUTCOME } from '../../js/evo/chase-outcome.js';
import { FLAG } from './chase-opening.mjs';

/**
 * The bars of the doc's "T7i prediction and detector" paragraph, fixed before the diagnostic was run. A3-catch holds when the
 * starved hunters' catches are under `catchRatio` of the catches the lived hunters' per-bin catch share expects over the starved
 * hunters' own chases, and (pooled) on at least `seedShare` of the seeds, rounded up. A3-exposure holds when the starved hunters'
 * idle-sighting share is under `exposureRatio` of the world's.
 */
export const BARS = Object.freeze({ catchRatio: 2 / 3, seedShare: 0.75, exposureRatio: 0.5 });

/** The inner age bin edges in ticks; the last bin runs from the last edge to `juvenileTicks` (bins [0,500), [500,1000), [1000,2000), [2000,3000)). */
export const AGE_EDGES = Object.freeze([500, 1000, 2000]);
export const BIN_COUNT = AGE_EDGES.length + 1;

/**
 * @param {number} age the hunter's age at the opening, in ticks
 * @returns {number} its age bin, 0 to `BIN_COUNT - 1` (an age past the last edge is in the last bin; callers drop ages from `juvenileTicks`)
 */
export function binOf(age) {
    let bin = 0;
    while (bin < AGE_EDGES.length && !(age < AGE_EDGES[bin])) {
        bin += 1;
    }
    return bin;
}

/** @typedef {{chases: Float64Array, caught: Float64Array, escaped: Float64Array, gaveUp: Float64Array, ticks: Float64Array}} Group per age bin */
/** @typedef {{age: number, outcome: number, ticks: number}} ChaseRecord a resolved chase: the age at its opening, its end class, its length */
/** @typedef {{hunterTicks: number, sightTicks: number}} Exposure hunter ticks and idle-sighting ticks */

/** @returns {Group} an empty group */
export function createGroup() {
    const bins = () => new Float64Array(BIN_COUNT);
    return { chases: bins(), caught: bins(), escaped: bins(), gaveUp: bins(), ticks: bins() };
}

/** @returns {Exposure} an empty exposure */
export const createExposure = () => ({ hunterTicks: 0, sightTicks: 0 });

/**
 * @param {Group} group the group, updated in place
 * @param {ChaseRecord} chase the chase
 * @returns {void}
 */
export function addChase(group, { age, outcome, ticks }) {
    const bin = binOf(age);
    group.chases[bin] += 1;
    group.ticks[bin] += ticks;
    if (outcome === CHASE_OUTCOME.CAUGHT) {
        group.caught[bin] += 1;
    } else if (outcome === CHASE_OUTCOME.ESCAPED) {
        group.escaped[bin] += 1;
    } else {
        group.gaveUp[bin] += 1;
    }
}

/**
 * @param {Group} group the group, updated in place
 * @param {ChaseRecord[]} chases a settled life's chases
 * @returns {void}
 */
export function foldChases(group, chases) {
    for (const chase of chases) {
        addChase(group, chase);
    }
}

/**
 * @param {Group} into the group to add to
 * @param {Group} from the group to add
 * @returns {void}
 */
export function addGroup(into, from) {
    for (const key of /** @type {const} */ (['chases', 'caught', 'escaped', 'gaveUp', 'ticks'])) {
        for (let b = 0; b < BIN_COUNT; b++) {
            into[key][b] += from[key][b];
        }
    }
}

/**
 * @param {Exposure} into the exposure to add to
 * @param {Exposure} from the exposure to add
 * @returns {void}
 */
export function addExposure(into, from) {
    into.hunterTicks += from.hunterTicks;
    into.sightTicks += from.sightTicks;
}

/**
 * Folds a slot's recorded ticks (up to the ring's window, the last ones) into an exposure: every recorded tick is a hunter tick, one
 * with a chance flag (prey in view while idle, or the chase opening) is an idle-sighting tick.
 * @param {import('./chase-opening.mjs').OpeningRings} rings the rings
 * @param {number} slot the starved hunter's slot
 * @param {Exposure} exposure the exposure, updated in place
 * @returns {void}
 */
export function foldExposure(rings, slot, exposure) {
    const base = slot * rings.window;
    for (let i = 0; i < rings.count[slot]; i++) {
        exposure.hunterTicks += 1;
        exposure.sightTicks += rings.flag[base + i] === FLAG.NONE ? 0 : 1;
    }
}

/** @typedef {{starved: Group, lived: Group, worldExposure: Exposure, starvedExposure: Exposure, lives: {starved: number, lived: number}}} Reading one seed's reading */

/** @returns {Reading} an empty reading */
export function createReading() {
    return {
        starved: createGroup(),
        lived: createGroup(),
        worldExposure: createExposure(),
        starvedExposure: createExposure(),
        lives: { starved: 0, lived: 0 },
    };
}

/**
 * @param {Reading} into the reading to add to
 * @param {Reading} from the reading to add
 * @returns {void}
 */
export function addReading(into, from) {
    addGroup(into.starved, from.starved);
    addGroup(into.lived, from.lived);
    addExposure(into.worldExposure, from.worldExposure);
    addExposure(into.starvedExposure, from.starvedExposure);
    into.lives.starved += from.lives.starved;
    into.lives.lived += from.lives.lived;
}

/** @typedef {{verdict: 'holds' | 'refused' | 'no data', line: string, ratio?: number}} Verdict */

const sum = (/** @type {Float64Array} */ a) => a.reduce((x, y) => x + y, 0);

/**
 * @param {Group} starved the starved group
 * @param {Group} lived the lived group
 * @returns {{caught: number, expected: number, ratio: number} | null} the starved catches, those the lived catch share per bin expects
 *   over the starved chases (a bin the lived group has no chases in is left out of the expectation, and of the caught count), and
 *   their ratio; null when no bin is usable or nothing is expected
 */
export function catchReading(starved, lived) {
    let expected = 0;
    let caught = 0;
    for (let b = 0; b < BIN_COUNT; b++) {
        if (lived.chases[b] > 0) {
            expected += (starved.chases[b] * lived.caught[b]) / lived.chases[b];
            caught += starved.caught[b];
        }
    }
    return expected === 0 ? null : { caught, expected, ratio: caught / expected };
}

/**
 * @param {Group} starved the starved group
 * @param {Group} lived the lived group
 * @param {{holding: number, seeds: number}} [seeds] the pooled reading also asks it of the seeds: how many held, of how many
 * @returns {Verdict} A3-catch
 */
export function verdictCatch(starved, lived, seeds) {
    const reading = catchReading(starved, lived);
    if (reading === null) {
        return {
            verdict: 'no data',
            line: `A3-catch: no data (starved ${sum(starved.chases)} chases, lived ${sum(lived.chases)})`,
        };
    }
    const need = seeds === undefined ? 0 : Math.ceil(BARS.seedShare * seeds.seeds);
    const detail = `starved caught ${reading.caught} against ${reading.expected.toFixed(1)} the lived catch share expects, ratio ${reading.ratio.toFixed(2)} (bar: under ${BARS.catchRatio.toFixed(2)})`;
    const seedText =
        seeds === undefined
            ? ''
            : `; holds on ${seeds.holding} of ${seeds.seeds} seeds (bar: at least three quarters of the seeds, rounded up, so ${need})`;
    const holds = reading.ratio < BARS.catchRatio && (seeds === undefined || seeds.holding >= need);
    return {
        verdict: holds ? 'holds' : 'refused',
        line: `A3-catch ${holds ? 'holds' : 'refused'}: ${detail}${seedText}`,
        ratio: reading.ratio,
    };
}

/**
 * @param {Exposure} starved the starved hunters' last 500 ticks
 * @param {Exposure} world every hunter tick after burn-in
 * @returns {Verdict} A3-exposure
 */
export function verdictExposure(starved, world) {
    if (starved.hunterTicks === 0 || world.hunterTicks === 0) {
        return {
            verdict: 'no data',
            line: `A3-exposure: no data (${starved.hunterTicks} starved hunter ticks, ${world.hunterTicks} world)`,
        };
    }
    const low = starved.sightTicks / starved.hunterTicks;
    const high = world.sightTicks / world.hunterTicks;
    const holds = low < BARS.exposureRatio * high;
    return {
        verdict: holds ? 'holds' : 'refused',
        line: `A3-exposure ${holds ? 'holds' : 'refused'}: starved idle-sighting share ${low.toFixed(2)} against world ${high.toFixed(2)} (bar: under ${BARS.exposureRatio} of it)`,
    };
}

/** @param {number} n @param {number} d @returns {string} `n / d` to two places, or `-` */
const share = (n, d) => (d === 0 ? '-' : (n / d).toFixed(2));

/**
 * @param {string} name the group
 * @param {Group} group its table
 * @returns {string[]} one row per age bin: chases, catch, escape and give-up shares, mean chase ticks
 */
export function formatGroup(name, group) {
    const out = [`${name}: age at opening, chases, catch / escape / give-up share, mean chase ticks`];
    const labels = ['0-500', '500-1000', '1000-2000', '2000-juv'];
    for (let b = 0; b < BIN_COUNT; b++) {
        const n = group.chases[b];
        out.push(
            `  ${labels[b].padEnd(9)} ${String(n).padStart(6)}  ${share(group.caught[b], n)} / ${share(group.escaped[b], n)} / ${share(group.gaveUp[b], n)}  ${share(group.ticks[b], n)}`,
        );
    }
    return out;
}

/**
 * @param {string} name the population
 * @param {Exposure} exposure its exposure
 * @returns {string} its idle-sighting share
 */
export const formatExposure = (name, exposure) =>
    `${name}: idle sightings ${share(exposure.sightTicks, exposure.hunterTicks)} of ${exposure.hunterTicks} hunter ticks`;
