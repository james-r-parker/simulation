// The bite-kick reading's pure core (fair-chase.md, "T7k prediction and detector"): the gap in mean log kick between the hunters that
// starve and those that live, per age bin weighted by the starved hunters' bites, splits exactly into the gap in the log of each factor of
// a bite's kick (`kickOf` in `js/sim/feeding.js`: biteCost x victim size / biter size x fullness x victim kickMultiplier). No world, no
// RNG: `bite-kicks-world.mjs` feeds it from a running world, tests by hand.

import { BIN_COUNT, binOf } from './chase-losers.mjs';

/**
 * The bars of the doc's "T7k prediction and detector" paragraph, fixed before the diagnostic was built or run. A5-small and A5-target
 * hold when their terms carry at least `gapShare` of the log-kick gap; A5-parent holds when the starved hunters' mothers' mean
 * `childShare` is under `parentRatio` of the lived hunters' mothers'. A bite's recomputed kick is matched when it is within
 * `matchTolerance` (relative) of the kick the sim's ledger booked.
 */
export const KICK_BARS = Object.freeze({ gapShare: 0.5, parentRatio: 0.8, matchTolerance: 0.01 });

/** The summed columns per bin: the six log terms (the first five add up to the sixth), then the raw means shown in the table. */
export const COLUMNS = Object.freeze([
    'logBiteCost',
    'minusLogBiterSize',
    'logVictimSize',
    'logFullness',
    'logKickMult',
    'logKick',
    'kick',
    'gain',
    'biterSize',
    'victimSize',
    'fullness',
    'kickMult',
]);
const WIDTH = COLUMNS.length;
const LOG_TERMS = 6;

/**
 * @typedef {{age: number, biteCost: number, biterSize: number, victimSize: number, fullness: number, kickMult: number, kick: number, gain: number}} Bite
 *   one landed bite by one hunter: the factors at the bite, the kick the ledger booked and the energy gained
 * @typedef {{age: number, excluded: 'multi' | 'unattributed'}} Excluded a tick's bites that cannot be read: several by one hunter, or energy gained with no bite found
 * @typedef {{matched: number, mismatched: number, degenerate: number, multi: number, unattributed: number}} Check counts of every bite seen
 * @typedef {{bites: Float64Array, sums: Float64Array, births: {n: number, motherEnergy: number, childShare: number}}} KickGroup
 */

/** @returns {Check} an empty check */
export const createCheck = () => ({ matched: 0, mismatched: 0, degenerate: 0, multi: 0, unattributed: 0 });

/** @returns {KickGroup} an empty group */
export const createKickGroup = () => ({
    bites: new Float64Array(BIN_COUNT),
    sums: new Float64Array(BIN_COUNT * WIDTH),
    births: { n: 0, motherEnergy: 0, childShare: 0 },
});

/**
 * @param {Bite} bite the bite
 * @returns {number} the kick its factors give, as `kickOf` computes it
 */
export const recomputedKick = ({ biteCost, biterSize, victimSize, fullness, kickMult }) =>
    biteCost * (victimSize / biterSize) * fullness * kickMult;

/**
 * Classifies a bite by the detector's own check: the kick recomputed from the factors against the kick the ledger booked.
 * @param {Bite} bite the bite
 * @returns {'matched' | 'mismatched' | 'degenerate'} `degenerate` when a factor or the booked kick is not positive (no log to take)
 */
export function classify(bite) {
    const predicted = recomputedKick(bite);
    if (!(predicted > 0) || !(bite.kick > 0) || !Number.isFinite(predicted)) {
        return 'degenerate';
    }
    return Math.abs(predicted - bite.kick) <= KICK_BARS.matchTolerance * bite.kick ? 'matched' : 'mismatched';
}

/**
 * Counts one bite or excluded record in the check and, for a matched bite, adds it to the group's bin.
 * @param {{group: KickGroup, check: Check}} into the group and the check, updated in place
 * @param {Bite | Excluded} record the record
 * @returns {void}
 */
export function addBite({ group, check }, record) {
    if ('excluded' in record) {
        check[record.excluded] += 1;
        return;
    }
    const bite = /** @type {Bite} */ (record);
    const kind = classify(bite);
    check[kind] += 1;
    if (kind !== 'matched') {
        return;
    }
    const bin = binOf(bite.age);
    const base = bin * WIDTH;
    const { sums } = group;
    group.bites[bin] += 1;
    sums[base] += Math.log(bite.biteCost);
    sums[base + 1] -= Math.log(bite.biterSize);
    sums[base + 2] += Math.log(bite.victimSize);
    sums[base + 3] += Math.log(bite.fullness);
    sums[base + 4] += Math.log(bite.kickMult);
    sums[base + 5] += Math.log(recomputedKick(bite));
    sums[base + 6] += bite.kick;
    sums[base + 7] += bite.gain;
    sums[base + 8] += bite.biterSize;
    sums[base + 9] += bite.victimSize;
    sums[base + 10] += bite.fullness;
    sums[base + 11] += bite.kickMult;
}

/**
 * @param {KickGroup} group the group, updated in place
 * @param {{motherEnergy: number, childShare: number}} birth a settled life's birth: the mother's energy before the gift and her `childShare`
 * @returns {void}
 */
export function addBirth(group, { motherEnergy, childShare }) {
    group.births.n += 1;
    group.births.motherEnergy += motherEnergy;
    group.births.childShare += childShare;
}

/**
 * @param {KickGroup} into the group to add to
 * @param {KickGroup} from the group to add
 * @returns {void}
 */
export function addKickGroup(into, from) {
    for (let i = 0; i < into.sums.length; i++) {
        into.sums[i] += from.sums[i];
    }
    for (let b = 0; b < BIN_COUNT; b++) {
        into.bites[b] += from.bites[b];
    }
    into.births.n += from.births.n;
    into.births.motherEnergy += from.births.motherEnergy;
    into.births.childShare += from.births.childShare;
}

/** @typedef {{starved: KickGroup, lived: KickGroup, check: Check}} KickReading one seed's, or the pooled, bite-kick reading */

/** @returns {KickReading} an empty reading */
export const createKickReading = () => ({ starved: createKickGroup(), lived: createKickGroup(), check: createCheck() });

/**
 * @param {KickReading} into the reading to add to
 * @param {KickReading} from the reading to add
 * @returns {void}
 */
export function addKickReading(into, from) {
    addKickGroup(into.starved, from.starved);
    addKickGroup(into.lived, from.lived);
    for (const key of /** @type {const} */ (['matched', 'mismatched', 'degenerate', 'multi', 'unattributed'])) {
        into.check[key] += from.check[key];
    }
}

/**
 * The gap per log term: the sum over age bins of the starved bites in the bin times the difference of the groups' bin means, over the
 * starved bites in the usable bins (a bin either group has no bites in is left out).
 * @param {KickGroup} starved the starved group
 * @param {KickGroup} lived the lived group
 * @returns {{bites: number, biteCost: number, biter: number, victim: number, fullness: number, kickMult: number, logKick: number, termSum: number} | null}
 *   the gaps (`biter` is the gap in minus the log of the biter's size), `termSum` the five terms added; null when no bin is usable
 */
export function termGaps(starved, lived) {
    const gaps = new Float64Array(LOG_TERMS);
    let bites = 0;
    for (let b = 0; b < BIN_COUNT; b++) {
        const s = starved.bites[b];
        const l = lived.bites[b];
        if (s > 0 && l > 0) {
            bites += s;
            for (let t = 0; t < LOG_TERMS; t++) {
                gaps[t] += s * (starved.sums[b * WIDTH + t] / s - lived.sums[b * WIDTH + t] / l);
            }
        }
    }
    if (bites === 0) {
        return null;
    }
    for (let t = 0; t < LOG_TERMS; t++) {
        gaps[t] /= bites;
    }
    const [biteCost, biter, victim, fullness, kickMult, logKick] = gaps;
    return {
        bites,
        biteCost,
        biter,
        victim,
        fullness,
        kickMult,
        logKick,
        termSum: gaps[0] + gaps[1] + gaps[2] + gaps[3] + gaps[4],
    };
}

/** @typedef {{verdict: 'holds' | 'refused' | 'no data', line: string, ratio?: number}} KickVerdict */

/**
 * @param {{name: string, gaps: ReturnType<typeof termGaps>, part: (g: NonNullable<ReturnType<typeof termGaps>>) => number, what: string}} spec the verdict
 * @returns {KickVerdict} the verdict: holds when `part` carries at least `gapShare` of the log-kick gap
 */
function shareVerdict({ name, gaps, part, what }) {
    if (gaps === null) {
        return { verdict: 'no data', line: `${name}: no data (no age bin has both starved and lived bites)` };
    }
    if (!(gaps.logKick > 0)) {
        return {
            verdict: 'refused',
            line: `${name} refused: the log-kick gap is ${gaps.logKick.toFixed(4)}, not above 0 (the starved hunters' kick is not smaller)`,
        };
    }
    const ratio = part(gaps) / gaps.logKick;
    const holds = ratio >= KICK_BARS.gapShare;
    return {
        verdict: holds ? 'holds' : 'refused',
        line: `${name} ${holds ? 'holds' : 'refused'}: ${what} carry ${(100 * ratio).toFixed(0)}% of the log-kick gap ${gaps.logKick.toFixed(4)} (bar: at least ${100 * KICK_BARS.gapShare}%)`,
        ratio,
    };
}

/**
 * @param {KickGroup} starved the starved group
 * @param {KickGroup} lived the lived group
 * @returns {KickVerdict} A5-small: the biter's size term carries at least half of the log-kick gap
 */
export const verdictSmall = (starved, lived) =>
    shareVerdict({
        name: 'A5-small',
        gaps: termGaps(starved, lived),
        part: (g) => g.biter,
        what: 'the biter size term',
    });

/**
 * @param {KickGroup} starved the starved group
 * @param {KickGroup} lived the lived group
 * @returns {KickVerdict} A5-target: the victim terms (size, fullness, kick multiplier) carry at least half of the log-kick gap
 */
export const verdictTarget = (starved, lived) =>
    shareVerdict({
        name: 'A5-target',
        gaps: termGaps(starved, lived),
        part: (g) => g.victim + g.fullness + g.kickMult,
        what: 'the victim terms (size, fullness, kick multiplier)',
    });

/**
 * @param {KickGroup} group a group
 * @returns {number} the mean `childShare` of its mothers (NaN with no births)
 */
export const meanChildShare = (group) => group.births.childShare / group.births.n;

/**
 * @param {KickGroup} starved the starved group
 * @param {KickGroup} lived the lived group
 * @returns {KickVerdict} A5-parent: the starved hunters' mothers' mean `childShare` is under `parentRatio` of the lived hunters' mothers'
 */
export function verdictParent(starved, lived) {
    const low = meanChildShare(starved);
    const high = meanChildShare(lived);
    if (starved.births.n === 0 || lived.births.n === 0 || !(high > 0)) {
        return {
            verdict: 'no data',
            line: `A5-parent: no data (${starved.births.n} starved births, ${lived.births.n} lived)`,
        };
    }
    const ratio = low / high;
    const holds = ratio < KICK_BARS.parentRatio;
    return {
        verdict: holds ? 'holds' : 'refused',
        line: `A5-parent ${holds ? 'holds' : 'refused'}: starved mothers' mean childShare ${low.toFixed(3)} against lived ${high.toFixed(3)}, ratio ${ratio.toFixed(2)} (bar: under ${KICK_BARS.parentRatio})`,
        ratio,
    };
}

/**
 * @param {KickGroup} starved the starved group
 * @param {KickGroup} lived the lived group
 * @returns {KickVerdict[]} A5-small, A5-target and A5-parent
 */
export const kickVerdicts = (starved, lived) => [
    verdictSmall(starved, lived),
    verdictTarget(starved, lived),
    verdictParent(starved, lived),
];
