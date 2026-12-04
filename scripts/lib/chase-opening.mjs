// The chase-opening reading's pure core (fair-chase.md, "T7h prediction and detector"): per sighting, how often does a hunter that is
// not in a chase open one, by energy (over `initialEnergy`) and sprint-store level, for every hunter tick after burn-in (the world) and for the
// starved hunters' last `WINDOW` ticks. No world, no RNG: `chase-opening-world.mjs` feeds it from a running world, tests by hand.

import { advanceRing, resetSlot, ringBase, WINDOW } from './starved-hunters.mjs';

/** Quarters per axis of the table; a cell is `energyBin * BINS + storeBin`. */
export const BINS = 4;
const CELLS = BINS * BINS;

/**
 * The bars of the doc's "T7h prediction and detector" paragraph, fixed before the diagnostic was run. A2-energy holds when the
 * world's rate in energy bin 0 (under a quarter of the start stock) is under `ratio` times its rate over energy bins `topFrom` and up (half the start stock and more); A2-store when the rate with
 * the store under `lowStore` is under `ratio` times its rate with the store at `highStore` or more (both in quarters here); A2-brain
 * when the starved hunters' openings are under `ratio` of the openings the world's per-cell rates expect over the starved
 * hunters' own chance ticks.
 */
export const BARS = Object.freeze({ ratio: 0.5, lowQuarter: 0, topFrom: 2, highStoreFrom: 3 });

/**
 * @param {number} share a share, 0 up (above 1 is the top quarter)
 * @returns {number} its quarter, 0 to 3 (a NaN reads as the top)
 */
export function quarterOf(share) {
    if (!(share < 1)) {
        return BINS - 1;
    }
    return Math.max(0, Math.floor(share * BINS));
}

/**
 * The energy bin edges, in units of `initialEnergy` (the stock a hunter starts with). Quarters of the specialisation's maximum
 * put nearly every hunter tick in the bottom bin (a hunter holds 200 to 750 of a 10000 maximum), so the bins were moved to the
 * start stock before the run (fair-chase.md, T7h): under a quarter of it, under a half, under all of it, and above it.
 */
export const ENERGY_EDGES = Object.freeze([0.25, 0.5, 1]);

/**
 * @param {number} energyRatio energy over `initialEnergy`
 * @returns {number} its bin, 0 to 3 (a NaN reads as the top)
 */
export function energyBinOf(energyRatio) {
    let bin = 0;
    while (bin < ENERGY_EDGES.length && !(energyRatio < ENERGY_EDGES[bin])) {
        bin += 1;
    }
    return bin;
}

/**
 * @param {number} energyRatio energy over `initialEnergy`
 * @param {number} storeLevel the sprint store, 0 to 1
 * @returns {number} the table cell
 */
export function cellOf(energyRatio, storeLevel) {
    return energyBinOf(energyRatio) * BINS + quarterOf(storeLevel);
}

/** @typedef {{chances: Float64Array, openings: Float64Array}} Table chance ticks and openings per cell */

/** @returns {Table} an empty table */
export function createTable() {
    return { chances: new Float64Array(CELLS), openings: new Float64Array(CELLS) };
}

/**
 * @param {Table} table the table, updated in place
 * @param {number} cell the cell
 * @param {boolean} opened whether the chase opened this tick
 * @returns {void}
 */
export function addChance(table, cell, opened) {
    table.chances[cell] += 1;
    table.openings[cell] += opened ? 1 : 0;
}

/**
 * @param {Table} into the table to add to
 * @param {Table} from the table to add
 * @returns {void}
 */
export function addTable(into, from) {
    for (let i = 0; i < CELLS; i++) {
        into.chances[i] += from.chances[i];
        into.openings[i] += from.openings[i];
    }
}

/** Per-tick flag in a ring: no chance, a chance, a chance that opened. */
export const FLAG = Object.freeze({ NONE: 0, CHANCE: 1, OPENED: 2 });

/**
 * @typedef {object} OpeningRings
 * @property {number} window the ticks kept per slot
 * @property {Uint16Array} count the ticks recorded since the slot's last reset, per slot (capped at `window`)
 * @property {Uint16Array} head the next write position, per slot
 * @property {Uint8Array} cell `slot * window + i`: the cell that tick
 * @property {Uint8Array} flag `slot * window + i`: a `FLAG`
 */

/**
 * @param {number} slots the slot count of the world
 * @param {number} [window] the ticks to keep per slot
 * @returns {OpeningRings} empty rings
 */
export function createOpeningRings(slots, window = WINDOW) {
    return {
        ...ringBase(slots, window),
        cell: new Uint8Array(slots * window),
        flag: new Uint8Array(slots * window),
    };
}

/** Forgets a slot's ticks (a birth in it, or it is not a live hunter). */
export const resetOpeningSlot = resetSlot;

/**
 * Notes one tick of a live hunter. Allocates nothing.
 * @param {OpeningRings} rings the rings, updated in place
 * @param {number} slot the hunter's slot
 * @param {number} cell the cell its energy and store put it in
 * @param {number} flag a `FLAG`
 * @returns {void}
 */
export function recordOpeningTick(rings, slot, cell, flag) {
    const at = slot * rings.window + rings.head[slot];
    rings.cell[at] = cell;
    rings.flag[at] = flag;
    advanceRing(rings, slot);
}

/**
 * Folds a slot's recorded ticks (up to `window`, the last ones) into a table.
 * @param {OpeningRings} rings the rings
 * @param {number} slot the starved hunter's slot
 * @param {Table} table the starved table, updated in place
 * @returns {void}
 */
export function foldRing(rings, slot, table) {
    const base = slot * rings.window;
    for (let i = 0; i < rings.count[slot]; i++) {
        const flag = rings.flag[base + i];
        if (flag !== FLAG.NONE) {
            addChance(table, rings.cell[base + i], flag === FLAG.OPENED);
        }
    }
}

/**
 * @param {Table} table a table
 * @param {(cell: number) => boolean} pick which cells to sum
 * @returns {{chances: number, openings: number}} their totals
 */
export function sumCells(table, pick) {
    let chances = 0;
    let openings = 0;
    for (let c = 0; c < CELLS; c++) {
        if (pick(c)) {
            chances += table.chances[c];
            openings += table.openings[c];
        }
    }
    return { chances, openings };
}

/** @param {{chances: number, openings: number}} s totals @returns {number} openings per 100 chances (NaN for none) */
export function rateOf(s) {
    return s.chances === 0 ? NaN : (100 * s.openings) / s.chances;
}

/** @typedef {{verdict: 'holds' | 'refused' | 'no data', line: string}} Verdict */

/** @param {number} n @returns {string} a rate to two places, or `-` */
const fmt = (n) => (Number.isNaN(n) ? '-' : n.toFixed(2));

/**
 * @param {string} name the reading
 * @param {number} low the rate under test
 * @param {number} high the rate it is compared with
 * @param {string} detail what the two are
 * @returns {Verdict} holds when `low` is under `BARS.ratio` times `high`, no data when either is missing
 */
function compare(name, low, high, detail) {
    if (Number.isNaN(low) || Number.isNaN(high)) {
        return { verdict: 'no data', line: `${name}: no data (${detail}: ${fmt(low)} against ${fmt(high)})` };
    }
    const holds = low < BARS.ratio * high;
    return {
        verdict: holds ? 'holds' : 'refused',
        line: `${name} ${holds ? 'holds' : 'refused'}: ${detail}, ${fmt(low)} against ${fmt(high)} per 100 chances (bar: under ${BARS.ratio} of it)`,
    };
}

/** @param {Table} world the world's table @returns {Verdict} A2-energy */
export function verdictEnergy(world) {
    const low = rateOf(sumCells(world, (c) => Math.floor(c / BINS) === BARS.lowQuarter));
    const high = rateOf(sumCells(world, (c) => Math.floor(c / BINS) >= BARS.topFrom));
    return compare('A2-energy', low, high, 'world rate under a quarter of the start stock against half of it and up');
}

/** @param {Table} world the world's table @returns {Verdict} A2-store */
export function verdictStore(world) {
    const low = rateOf(sumCells(world, (c) => c % BINS === 0));
    const high = rateOf(sumCells(world, (c) => c % BINS >= BARS.highStoreFrom));
    return compare('A2-store', low, high, 'world rate at store under 0.25 against store 0.75 and up');
}

/**
 * @param {Table} world the world's table
 * @param {Table} starved the starved hunters' table
 * @returns {Verdict} A2-brain: starved openings against those the world's rate per cell expects over the starved chance ticks
 *   (a cell the world never had a chance in is left out of both)
 */
export function verdictBrain(world, starved) {
    let expected = 0;
    let seen = 0;
    let openings = 0;
    for (let c = 0; c < CELLS; c++) {
        if (world.chances[c] > 0) {
            expected += (starved.chances[c] * world.openings[c]) / world.chances[c];
            seen += starved.chances[c];
            openings += starved.openings[c];
        }
    }
    const detail = `starved openings ${openings} against ${expected.toFixed(1)} the world's rates expect over ${seen} chance ticks`;
    if (seen === 0 || expected === 0) {
        return { verdict: 'no data', line: `A2-brain: no data (${detail})` };
    }
    const ratio = openings / expected;
    const holds = ratio < BARS.ratio;
    return {
        verdict: holds ? 'holds' : 'refused',
        line: `A2-brain ${holds ? 'holds' : 'refused'}: ${detail}, ratio ${ratio.toFixed(2)} (bar: under ${BARS.ratio})`,
    };
}

/** @param {Table} table @returns {number[]} the table as a plain 16-array of rates (NaN to null by JSON) */
const rates = (table) => Array.from(table.chances, (n, c) => (n === 0 ? NaN : (100 * table.openings[c]) / n));

/**
 * @param {string} name the population
 * @param {Table} table its table
 * @returns {string[]} the chances and rate grids (rows energy bins of the start stock, columns store quarters) and both marginals
 */
export function formatTable(name, table) {
    const out = [
        `${name}: rows energy over initialEnergy (<0.25, <0.5, <1, 1+), columns sprint store quarters; chance ticks, then openings per 100`,
    ];
    const r = rates(table);
    for (let e = 0; e < BINS; e++) {
        const cols = Array.from(
            { length: BINS },
            (_, s) => `${String(table.chances[e * BINS + s]).padStart(9)} ${fmt(r[e * BINS + s]).padStart(7)}`,
        );
        out.push(`  energy q${e}: ${cols.join(' |')}`);
    }
    for (let k = 0; k < BINS; k++) {
        const en = sumCells(table, (c) => Math.floor(c / BINS) === k);
        const st = sumCells(table, (c) => c % BINS === k);
        out.push(
            `  q${k}: energy ${en.chances} chances, ${fmt(rateOf(en))} per 100; store ${st.chances} chances, ${fmt(rateOf(st))} per 100`,
        );
    }
    return out;
}

/**
 * @param {Table} world the world's table
 * @param {Table} starved the starved hunters' table
 * @returns {string[]} the three verdict lines
 */
export function verdictLines(world, starved) {
    return [verdictEnergy(world).line, verdictStore(world).line, verdictBrain(world, starved).line];
}
