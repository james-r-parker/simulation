// The energy-ledger reading's pure core (fair-chase.md, "T7j prediction and detector"): do the hunters that starve earn less, or spend
// more, per tick of life than hunters of the same age that go on to live, and are they born with less? The sim's per-slot ledger
// (`js/sim/hunter-ledger.js`) is cumulative from birth (`freeAgent` zeroes it, a hunter's specialisation is fixed at birth, so a
// spec-flip child's age and ledger both start at its birth), so a life's income and spend in an age bin is the difference of two
// snapshots. No world, no RNG, no allocation per tick: `energy-ledger-world.mjs` feeds it from a running world, tests by hand.

import { BIRTH_SOURCE } from '../../js/sim/hunter-ledger.js';

/** The ledger terms, in the order of the snapshot rows: income (kill, bite, carcass), then spend (standing, move, sprint, bite cost). */
export const TERMS = Object.freeze(['kill', 'bite', 'carcass', 'standing', 'move', 'sprint', 'biteCost']);
/** The world arrays behind `TERMS`. There is no per-slot herd income: `hunterIncomeBySpec` is per specialisation, so herd meals are not in income here. */
export const TERM_ARRAYS = Object.freeze([
    'ledgerKillEnergy',
    'ledgerBiteGain',
    'ledgerCarcass',
    'ledgerStanding',
    'ledgerMove',
    'ledgerSprint',
    'ledgerBiteCost',
]);
export const INCOME_TERMS = 3;
/** The ages at which a snapshot is taken; bin b runs from the previous edge (0 for the first) to `LEDGER_EDGES[b]`. */
export const LEDGER_EDGES = Object.freeze([500, 1000, 2000, 3000]);
export const LEDGER_BINS = LEDGER_EDGES.length;
export const SOURCE_COUNT = Object.keys(BIRTH_SOURCE).length;

const WIDTH = TERMS.length + 1;
/** Rows per slot: the start (all zero), one per edge, then the last tick read. */
const ROWS = LEDGER_EDGES.length + 2;
const LAST = ROWS - 1;

/**
 * @param {number} slots the world's slot count
 * @returns {{snap: Float64Array, next: Uint8Array}} the snapshots per slot (row: age, then the `TERMS`) and the next edge to snapshot
 */
export const createTrack = (slots) => ({
    snap: new Float64Array(slots * ROWS * WIDTH),
    next: new Uint8Array(slots),
});

/**
 * @param {ReturnType<typeof createTrack>} track the track
 * @param {number} slot a slot whose life began or ended
 * @returns {void}
 */
export function resetTrack(track, slot) {
    track.snap.fill(0, slot * ROWS * WIDTH, (slot + 1) * ROWS * WIDTH);
    track.next[slot] = 0;
}

/**
 * Reads a live hunter's ledger at the end of a tick: the last row, and the edge rows for each edge its age has reached.
 * @param {ReturnType<typeof createTrack>} track the track
 * @param {Record<string, any>} world the world, after the step
 * @param {number} slot a live hunter's slot
 * @returns {void}
 */
export function readTrack(track, world, slot) {
    const base = slot * ROWS * WIDTH;
    const last = base + LAST * WIDTH;
    const { snap } = track;
    const age = world.ageTicks[slot];
    snap[last] = age;
    for (let t = 0; t < TERMS.length; t++) {
        snap[last + 1 + t] = world[TERM_ARRAYS[t]][slot];
    }
    while (track.next[slot] < LEDGER_BINS && age >= LEDGER_EDGES[track.next[slot]]) {
        track.next[slot] += 1;
        snap.copyWithin(base + track.next[slot] * WIDTH, last, last + WIDTH);
    }
}

/** @typedef {{lives: number, ticks: Float64Array, terms: Float64Array, birthSum: number, sources: Float64Array}} LedgerGroup per age bin: ticks lived and energy per term; births: summed energy and count per birth source */

/** @returns {LedgerGroup} an empty group */
export const createLedgerGroup = () => ({
    lives: 0,
    ticks: new Float64Array(LEDGER_BINS),
    terms: new Float64Array(LEDGER_BINS * TERMS.length),
    birthSum: 0,
    sources: new Float64Array(SOURCE_COUNT),
});

/**
 * Folds a settled life's increments per bin: every bin it finished, and the partial bin it ended in (a starved hunter's ticks to its
 * last tick read). A lived life (snapshot at the last edge taken) has all four bins whole.
 * @param {LedgerGroup} group the group, updated in place
 * @param {ReturnType<typeof createTrack>} track the track
 * @param {number} slot the settled life's slot
 * @returns {void}
 */
export function foldTrack(group, track, slot) {
    const base = slot * ROWS * WIDTH;
    const done = track.next[slot];
    const bins = Math.min(done + 1, LEDGER_BINS);
    for (let b = 0; b < bins; b++) {
        const from = base + b * WIDTH;
        const to = base + (b < done ? b + 1 : LAST) * WIDTH;
        group.ticks[b] += track.snap[to] - track.snap[from];
        for (let t = 0; t < TERMS.length; t++) {
            group.terms[b * TERMS.length + t] += track.snap[to + 1 + t] - track.snap[from + 1 + t];
        }
    }
    group.lives += 1;
}

/**
 * @param {LedgerGroup} group the group, updated in place
 * @param {{energy: number, source: number}} birth the energy read on the birth tick and the `BIRTH_SOURCE`
 * @returns {void}
 */
export function foldBirth(group, { energy, source }) {
    group.birthSum += energy;
    group.sources[source] += 1;
}

/**
 * @param {LedgerGroup} into the group to add to
 * @param {LedgerGroup} from the group to add
 * @returns {void}
 */
export function addLedgerGroup(into, from) {
    into.lives += from.lives;
    into.birthSum += from.birthSum;
    for (const key of /** @type {const} */ (['ticks', 'terms', 'sources'])) {
        for (let i = 0; i < into[key].length; i++) {
            into[key][i] += from[key][i];
        }
    }
}

/** @typedef {{starved: LedgerGroup, lived: LedgerGroup}} LedgerReading one seed's, or the pooled, ledger reading */

/** @returns {LedgerReading} an empty reading */
export const createLedgerReading = () => ({ starved: createLedgerGroup(), lived: createLedgerGroup() });

/**
 * @param {LedgerReading} into the reading to add to
 * @param {LedgerReading} from the reading to add
 * @returns {void}
 */
export function addLedgerReading(into, from) {
    addLedgerGroup(into.starved, from.starved);
    addLedgerGroup(into.lived, from.lived);
}

/**
 * @param {LedgerGroup} group the group
 * @returns {number} its mean birth energy, or NaN with no births read
 */
export const meanBirthEnergy = (group) => group.birthSum / group.sources.reduce((x, y) => x + y, 0);

/**
 * @param {LedgerGroup} group the group
 * @param {number} bin an age bin
 * @param {number} from the first term
 * @param {number} to one past the last term
 * @returns {number} the group's energy over those terms in that bin
 */
export function binEnergy(group, bin, from, to) {
    let total = 0;
    for (let t = from; t < to; t++) {
        total += group.terms[bin * TERMS.length + t];
    }
    return total;
}
