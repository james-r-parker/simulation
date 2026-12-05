// The bite-cost split's pure core (fair-chase.md, "T7l prediction and detector"): `ledgerBiteCost` holds landed kicks, recoils and strike
// misses. Per tick of a hunter's life it is split into the three, by age bin (the energy ledger's bins), and the ticks that hold BITE with
// nothing in the jaws are counted. No world, no RNG: `bite-cost-world.mjs` feeds it from a running world, tests by hand.
//   - landed kick: the tick's bite-cost diff less its recoil, on a tick where a landed bite by the hunter was found (a strike miss on the
//     same tick cannot be told apart, but a hunter with a body in its jaws is not charged one);
//   - recoil: the diff of `world.recoilEnergyLife`;
//   - strike miss: the tick's bite-cost diff less its recoil, on a tick with no landed bite.

import { LEDGER_BINS, LEDGER_EDGES } from './energy-ledger.mjs';

/** @typedef {'ticks' | 'kick' | 'recoil' | 'miss' | 'empty' | 'recoils'} BiteField */

/** The summed fields per age bin. @type {readonly BiteField[]} */
export const FIELDS = Object.freeze(['ticks', 'kick', 'recoil', 'miss', 'empty', 'recoils']);
export const WIDTH = FIELDS.length;
/** Floating-point noise below this is clamped to 0; a remainder below its negative is a failed check. */
export const EPSILON = 1e-9;
/** The split's total must match the ledger's booked bite cost to this relative tolerance. */
export const MATCH_TOLERANCE = 1e-6;

/** @typedef {{lives: number, sums: Float64Array, negative: number}} BiteGroup per age bin, the `FIELDS` summed over the lives' ticks */
/** @typedef {{starved: BiteGroup, lived: BiteGroup}} BiteReading one seed's, or the pooled, bite-cost reading */

/** @param {number} age a hunter's age after the tick @returns {number} its ledger age bin (an edge's own tick is in the bin it closes) */
export function binOfAge(age) {
    let b = 0;
    while (b < LEDGER_BINS - 1 && age > LEDGER_EDGES[b]) {
        b += 1;
    }
    return b;
}

/**
 * @param {number} slots the world's slot count
 * @returns {{acc: Float64Array, negative: Uint32Array, seen: Uint8Array, sample: {age: number, total: number, recoil: number, landed: boolean, empty: boolean}}}
 *   per slot the summed fields per bin, the negative remainders, whether a first tick was read, and the sample the caller fills for `noteTick`
 */
export const createBiteTrack = (slots) => ({
    acc: new Float64Array(slots * LEDGER_BINS * WIDTH),
    negative: new Uint32Array(slots),
    seen: new Uint8Array(slots),
    sample: { age: 0, total: 0, recoil: 0, landed: false, empty: false },
});

/**
 * @param {ReturnType<typeof createBiteTrack>} track the track
 * @param {number} slot a slot whose life began or ended
 * @returns {void}
 */
export function resetBiteTrack(track, slot) {
    track.acc.fill(0, slot * LEDGER_BINS * WIDTH, (slot + 1) * LEDGER_BINS * WIDTH);
    track.negative[slot] = 0;
    track.seen[slot] = 0;
}

/**
 * Splits one tick of a hunter's bite cost: `track.sample` holds its age, the tick's bite-cost diff (`total`), its recoil diff, whether a landed
 * bite was found and whether it held BITE with empty jaws. A remainder clearly under 0 is counted and clamped.
 * @param {ReturnType<typeof createBiteTrack>} track the track, updated in place
 * @param {number} slot the hunter's slot
 * @returns {void}
 */
export function noteTick(track, slot) {
    const { age, total, recoil, landed, empty } = track.sample;
    const base = (slot * LEDGER_BINS + binOfAge(age)) * WIDTH;
    const { acc } = track;
    const rest = total - recoil;
    if (recoil < -EPSILON || rest < -EPSILON) {
        track.negative[slot] += 1;
    }
    const paid = Math.max(recoil, 0);
    const remainder = Math.max(rest, 0);
    acc[base] += 1;
    acc[base + (landed ? 1 : 3)] += remainder;
    acc[base + 2] += paid;
    acc[base + 4] += empty ? 1 : 0;
    acc[base + 5] += paid > 0 ? 1 : 0;
}

/** @returns {BiteGroup} an empty group */
export const createBiteGroup = () => ({ lives: 0, sums: new Float64Array(LEDGER_BINS * WIDTH), negative: 0 });

/**
 * Folds a settled life's bins into a group and clears the slot's sums.
 * @param {BiteGroup} group the group, updated in place
 * @param {ReturnType<typeof createBiteTrack>} track the track
 * @param {number} slot the settled life's slot
 * @returns {void}
 */
export function foldBiteTrack(group, track, slot) {
    const base = slot * LEDGER_BINS * WIDTH;
    for (let i = 0; i < group.sums.length; i++) {
        group.sums[i] += track.acc[base + i];
    }
    group.negative += track.negative[slot];
    group.lives += 1;
    resetBiteTrack(track, slot);
}

/**
 * @param {BiteGroup} into the group to add to
 * @param {BiteGroup} from the group to add
 * @returns {void}
 */
export function addBiteGroup(into, from) {
    for (let i = 0; i < into.sums.length; i++) {
        into.sums[i] += from.sums[i];
    }
    into.lives += from.lives;
    into.negative += from.negative;
}

/** @returns {BiteReading} an empty reading */
export const createBiteReading = () => ({ starved: createBiteGroup(), lived: createBiteGroup() });

/**
 * @param {BiteReading} into the reading to add to
 * @param {BiteReading} from the reading to add
 * @returns {void}
 */
export function addBiteReading(into, from) {
    addBiteGroup(into.starved, from.starved);
    addBiteGroup(into.lived, from.lived);
}

/**
 * @param {BiteGroup} group the group
 * @param {number} bin an age bin
 * @param {BiteField} field the field
 * @returns {number} the field's sum in that bin
 */
export const binField = (group, bin, field) => group.sums[bin * WIDTH + FIELDS.indexOf(field)];

/**
 * @param {BiteGroup} group the group
 * @param {BiteField} field the field
 * @returns {number} the field summed over all bins
 */
export function fieldTotal(group, field) {
    let total = 0;
    for (let b = 0; b < LEDGER_BINS; b++) {
        total += binField(group, b, field);
    }
    return total;
}

/**
 * @param {BiteReading} reading the reading
 * @param {number} booked the ledger's bite cost over the same lives (both groups)
 * @returns {{booked: number, kick: number, recoil: number, miss: number, negative: number, ok: boolean}} the split totals against the booked total
 */
export function splitCheck({ starved, lived }, booked) {
    const sum = (/** @type {'kick' | 'recoil' | 'miss'} */ f) => fieldTotal(starved, f) + fieldTotal(lived, f);
    const [kick, recoil, miss] = [sum('kick'), sum('recoil'), sum('miss')];
    const negative = starved.negative + lived.negative;
    const ok = negative === 0 && Math.abs(kick + recoil + miss - booked) <= MATCH_TOLERANCE * Math.max(1, booked);
    return { booked, kick, recoil, miss, negative, ok };
}
