// The starved-hunter diagnostic's pure core (fair-chase.md, "Juvenile hunters (T7e)", theories A and B): for each hunter that
// starves, what its last `WINDOW` ticks held - prey on its rays, chases and how they ended, the nearest carcass and whether it
// was ever in view - and the verdict lines for the two theories at the thresholds the doc wrote before the diagnostic. No world,
// no RNG: `starved-hunters-world.mjs` feeds it from a running world, tests feed it by hand.

import { CHASE_OUTCOME } from '../../js/evo/chase-outcome.js';

/** The ticks before a starvation the diagnostic reads. */
export const WINDOW = 500;

/**
 * The thresholds of the doc's "Prediction and detector" paragraph. A holds when the pooled prey-in-view share is under
 * `viewShare` and a starved hunter opens fewer than `chases` chases (the mean); it is refused when they open chases at the world's
 * rate (`worldChases`: `eval.hunter_catches_per_1k` 1.27 over `eval.chase_catch_share` 0.233, per `WINDOW` ticks) and lose most of
 * them. B holds when a carcass lies within `carcassPx` (twice `visionRange`) of at least `carcassShare` of the hunters, never in view.
 */
export const THRESHOLDS = Object.freeze({
    viewShare: 0.3,
    chases: 2,
    worldChases: ((1.27 / 0.233) * WINDOW) / 1000,
    lostShare: 0.5,
    carcassPx: 600,
    carcassShare: 0.5,
});

/**
 * @param {number} slots the slot count of the world
 * @param {number} window the ticks to keep per slot
 * @returns {{window: number, count: Uint16Array, head: Uint16Array}} the counters every ring set keeps per slot
 */
export function ringBase(slots, window) {
    return { window, count: new Uint16Array(slots), head: new Uint16Array(slots) };
}

/**
 * Moves a slot's write position on one tick (and counts the tick).
 * @param {{window: number, count: Uint16Array, head: Uint16Array}} rings the rings
 * @param {number} slot the slot
 * @returns {void}
 */
export function advanceRing(rings, slot) {
    rings.head[slot] = (rings.head[slot] + 1) % rings.window;
    rings.count[slot] = Math.min(rings.count[slot] + 1, rings.window);
}

/**
 * @typedef {object} Rings
 * @property {number} window the ticks kept per slot
 * @property {Uint16Array} count the ticks recorded since the slot's last reset, per slot (capped at `window`)
 * @property {Uint16Array} head the next write position, per slot
 * @property {Uint8Array} prey `slot * window + i`: 1 when any ray carried prey that tick
 * @property {Float32Array} carcass `slot * window + i`: the centre gap to the nearest carcass that tick (`Infinity` for none)
 */

/**
 * @param {number} slots the slot count of the world
 * @param {number} [window] the ticks to keep per slot
 * @returns {Rings} empty rings
 */
export function createRings(slots, window = WINDOW) {
    return {
        ...ringBase(slots, window),
        prey: new Uint8Array(slots * window),
        carcass: new Float32Array(slots * window).fill(Infinity),
    };
}

/**
 * Forgets a slot's ticks (a birth in it, or it is not a live hunter).
 * @param {{count: Uint16Array, head: Uint16Array}} rings the rings
 * @param {number} slot the slot
 * @returns {void}
 */
export function resetSlot(rings, slot) {
    rings.count[slot] = 0;
    rings.head[slot] = 0;
}

/**
 * Notes one tick of a live hunter. Allocates nothing.
 * @param {Rings} rings the rings, updated in place
 * @param {number} slot the hunter's slot
 * @param {boolean} prey whether any ray carried prey
 * @param {number} carcassGap the centre gap to the nearest carcass (`Infinity` for none)
 * @returns {void}
 */
export function recordTick(rings, slot, prey, carcassGap) {
    const at = slot * rings.window + rings.head[slot];
    rings.prey[at] = prey ? 1 : 0;
    rings.carcass[at] = carcassGap;
    advanceRing(rings, slot);
}

/**
 * @typedef {{outcome: number, openedTick: number, tick: number}} Chase a resolved chase: its `CHASE_OUTCOME`, the tick it opened
 *   and the tick it resolved
 */

/**
 * @typedef {object} HunterRow
 * @property {number} genomeId the hunter
 * @property {number} tick the tick it starved
 * @property {number} ticks the ticks read (`WINDOW`, or its age when younger)
 * @property {number} preyShare the share of them with prey on a ray
 * @property {{opened: number, caught: number, escaped: number, gaveUp: number}} chases the chases opened in the window and how
 *   they ended (an unresolved chase at death is not counted)
 * @property {number | null} carcassPx the nearest any carcass came to the hunter in the window (null when none stood)
 * @property {boolean} carcassSighted whether the carcass at that nearest approach was in view (within `vision`)
 */

/**
 * The row of a hunter that starved: reads its ring, newest tick last.
 * @param {Rings} rings the rings
 * @param {number} slot the slot
 * @param {{genomeId: number, tick: number, vision: number, chases: readonly Chase[]}} death the hunter, the tick it starved, its
 *   ray length and the chases it resolved this life
 * @returns {HunterRow} the row
 */
export function hunterRow(rings, slot, { genomeId, tick, vision, chases }) {
    const ticks = rings.count[slot];
    let prey = 0;
    let nearest = Infinity;
    for (let i = 0; i < ticks; i++) {
        const at = slot * rings.window + i;
        prey += rings.prey[at];
        nearest = Math.min(nearest, rings.carcass[at]);
    }
    const since = tick - ticks;
    const mine = chases.filter((c) => c.openedTick >= since);
    const ended = (/** @type {number} */ outcome) => mine.filter((c) => c.outcome === outcome).length;
    return {
        genomeId,
        tick,
        ticks,
        preyShare: ticks > 0 ? prey / ticks : 0,
        chases: {
            opened: mine.length,
            caught: ended(CHASE_OUTCOME.CAUGHT),
            escaped: ended(CHASE_OUTCOME.ESCAPED),
            gaveUp: ended(CHASE_OUTCOME.GAVE_UP),
        },
        carcassPx: Number.isFinite(nearest) ? nearest : null,
        carcassSighted: Number.isFinite(nearest) && nearest <= vision,
    };
}

/**
 * @typedef {object} Summary
 * @property {number} hunters the starved hunters read
 * @property {number} preyShare the pooled share of their ticks with prey on a ray
 * @property {number} chasesPerHunter the mean chases opened in the window
 * @property {number} lostShare the share of those chases that did not end in a catch
 * @property {number} nearCarcass the hunters with a carcass within `THRESHOLDS.carcassPx` at some tick
 * @property {number} blindToCarcass of those, the ones that never had it in view
 */

/**
 * @param {readonly HunterRow[]} rows the starved hunters' rows
 * @returns {Summary} the summary
 */
export function summarize(rows) {
    let ticks = 0;
    let prey = 0;
    let opened = 0;
    let caught = 0;
    let nearCarcass = 0;
    let blindToCarcass = 0;
    for (const row of rows) {
        ticks += row.ticks;
        prey += row.preyShare * row.ticks;
        opened += row.chases.opened;
        caught += row.chases.caught;
        const near = row.carcassPx !== null && row.carcassPx <= THRESHOLDS.carcassPx;
        nearCarcass += near ? 1 : 0;
        blindToCarcass += near && !row.carcassSighted ? 1 : 0;
    }
    return {
        hunters: rows.length,
        preyShare: ticks > 0 ? prey / ticks : 0,
        chasesPerHunter: rows.length > 0 ? opened / rows.length : 0,
        lostShare: opened > 0 ? (opened - caught) / opened : 0,
        nearCarcass,
        blindToCarcass,
    };
}

/**
 * @typedef {{verdict: 'holds' | 'refused' | 'neither' | 'no data', line: string}} Verdict
 */

/**
 * Theory A: hunters starve between encounters. Holds when prey is in view under `viewShare` of the ticks and under `chases` chases
 * are opened a hunter; refused when chases are opened at the world's rate and mostly lost; otherwise neither.
 * @param {Summary} s the summary
 * @returns {Verdict} the verdict
 */
export function verdictA(s) {
    const facts = `prey in view ${s.preyShare.toFixed(2)} of ticks (under ${THRESHOLDS.viewShare}), ${s.chasesPerHunter.toFixed(2)} chases a hunter (under ${THRESHOLDS.chases}; the world opens ${THRESHOLDS.worldChases.toFixed(2)}), ${s.lostShare.toFixed(2)} of them lost`;
    if (s.hunters === 0) {
        return { verdict: 'no data', line: 'A: no hunter starved in the run' };
    }
    if (s.preyShare < THRESHOLDS.viewShare && s.chasesPerHunter < THRESHOLDS.chases) {
        return { verdict: 'holds', line: `A holds: ${facts}` };
    }
    if (s.chasesPerHunter >= THRESHOLDS.worldChases && s.lostShare > THRESHOLDS.lostShare) {
        return { verdict: 'refused', line: `A refused: ${facts}` };
    }
    return { verdict: 'neither', line: `A neither held nor refused: ${facts}` };
}

/**
 * Theory B: the young have no scavenging bridge. Holds when, for at least `carcassShare` of the hunters, a carcass lay within
 * `carcassPx` at some tick of the window and the hunter never had it in view.
 * @param {Summary} s the summary
 * @returns {Verdict} the verdict
 */
export function verdictB(s) {
    if (s.hunters === 0) {
        return { verdict: 'no data', line: 'B: no hunter starved in the run' };
    }
    const share = s.blindToCarcass / s.hunters;
    const facts = `${s.blindToCarcass} of ${s.hunters} hunters (${share.toFixed(2)}, needs ${THRESHOLDS.carcassShare}) had a carcass within ${THRESHOLDS.carcassPx} px and never in view (${s.nearCarcass} had one within ${THRESHOLDS.carcassPx} px)`;
    return share >= THRESHOLDS.carcassShare
        ? { verdict: 'holds', line: `B holds: ${facts}` }
        : { verdict: 'refused', line: `B refused: ${facts}` };
}

/**
 * @param {readonly HunterRow[]} rows the rows
 * @returns {string[]} one table line per hunter, with a header
 */
export function formatRows(rows) {
    const head = ['genome', 'died', 'ticks', 'prey', 'chases', 'catch', 'escape', 'giveup', 'carcass px', 'sighted'];
    const lines = [head.map((h) => h.padStart(12)).join('')];
    for (const r of rows) {
        const cells = [
            r.genomeId,
            r.tick,
            r.ticks,
            r.preyShare.toFixed(2),
            r.chases.opened,
            r.chases.caught,
            r.chases.escaped,
            r.chases.gaveUp,
            r.carcassPx === null ? '-' : r.carcassPx.toFixed(0),
            r.carcassPx === null ? '-' : r.carcassSighted ? 'yes' : 'no',
        ];
        lines.push(cells.map((c) => String(c).padStart(12)).join(''));
    }
    return lines;
}
