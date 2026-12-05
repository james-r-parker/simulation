// Feeds `chase-opening.mjs` from a running world, as `starved-hunters-world.mjs` does (same headless, deterministic run). A chance tick
// is a live hunter, after burn-in, that was not in a chase when the tick began and has prey on a ray; it opens a chase when the
// approach scene's `openedTick` for its slot is this tick. "Not in a chase when the tick began" is the scene's phase after the previous
// tick's feed (`before`): the scene advances inside the feed, so the phase read after it already holds this tick's opening.

import { preyInView } from '../../js/evo/scene-search.js';
import { BURN_IN_TICKS } from '../../js/sim/burn-in.js';
import { DEATH_CAUSE } from '../../js/sim/events.js';
import { afterStart, observeScan, forEachLifeEvent, runHeadless } from './starved-hunters-world.mjs';
import {
    addChance,
    cellOf,
    createOpeningRings,
    createTable,
    FLAG,
    foldRing,
    recordOpeningTick,
    resetOpeningSlot,
} from './chase-opening.mjs';

const IDLE = 0;

/**
 * @param {Readonly<Record<string, any>>} config the world's config
 * @param {number} burnIn the first tick read
 * @returns {Record<string, any>} a collector: the two tables, the rings and the scene phase each slot had after the last tick
 */
export function createOpeningCollector(config, burnIn) {
    return {
        burnIn,
        world: createTable(),
        starved: createTable(),
        rings: createOpeningRings(config.maxAgents),
        before: new Uint8Array(config.maxAgents),
        handleEvents,
        readHunter,
        clearSlot: (/** @type {any} */ c, /** @type {number} */ slot) => resetOpeningSlot(c.rings, slot),
    };
}

/**
 * @param {Record<string, any>} world the world
 * @param {number} slot a live slot
 * @returns {number} the table cell of its energy (over `initialEnergy`) and store
 */
function cellOfSlot(world, slot) {
    const ratio = world.energy[slot] / world.config.initialEnergy;
    return cellOf(ratio, world.sprintStore === undefined ? 1 : world.sprintStore.level[slot]);
}

/**
 * Closes starved lives (from the rings up to the tick before) and clears born slots.
 * @param {Record<string, any>} c the collector
 * @param {Record<string, any>} world the world
 * @returns {void}
 */
function handleEvents(c, world) {
    forEachLifeEvent(
        world,
        (slot, hunter, cause) => {
            if (hunter && cause === DEATH_CAUSE.STARVED && world.tick >= c.burnIn) {
                foldRing(c.rings, slot, c.starved);
            }
            resetOpeningSlot(c.rings, slot);
        },
        (slot) => {
            resetOpeningSlot(c.rings, slot);
            c.before[slot] = IDLE;
        },
    );
}

/**
 * The chance a live hunter had this tick: it was not in a chase when the tick began and has prey on a ray (or opened a chase).
 * Shared with `chase-losers-world.mjs`, whose exposure is the same idle-sighting tick.
 * @param {Record<string, any>} world the world
 * @param {{phase: Uint8Array, openedTick: Float64Array}} approach the approach scene, after the feed
 * @param {number} slot a live hunter's slot
 * @param {number} before the slot's scene phase when the tick began
 * @returns {number} a `FLAG`
 */
export function chanceFlag(world, approach, slot, before) {
    if (before !== IDLE) {
        return FLAG.NONE;
    }
    const opened = approach.phase[slot] !== IDLE && approach.openedTick[slot] === world.tick;
    if (opened) {
        return FLAG.OPENED;
    }
    return preyInView(world, slot) ? FLAG.CHANCE : FLAG.NONE;
}

/**
 * Reads one live hunter's tick: a chance when it was not in a chase when the tick began and has prey on a ray (or opened one).
 * @param {Record<string, any>} c the collector
 * @param {Record<string, any>} world the world
 * @param {{phase: Uint8Array, openedTick: Float64Array}} approach the approach scene
 * @param {number} slot a live hunter's slot
 * @returns {void}
 */
function readHunter(c, world, approach, slot) {
    const flag = chanceFlag(world, approach, slot, c.before[slot]);
    let cell = 0;
    if (flag !== FLAG.NONE) {
        cell = cellOfSlot(world, slot);
        addChance(c.world, cell, flag === FLAG.OPENED);
    }
    recordOpeningTick(c.rings, slot, cell, flag);
}

/**
 * Reads the tick just stepped.
 * @param {Record<string, any>} c the collector
 * @param {Record<string, any>} world the world, after the step and the observer's feed
 * @param {{phase: Uint8Array, openedTick: Float64Array}} approach the observer's approach scene
 * @returns {void}
 */
export const observeOpeningTick = observeScan;

/**
 * Runs one seed headless and returns the two tables.
 * @param {{seed: number, ticks: number, configOverrides?: Record<string, any>, policy?: string, burnIn?: number}} options the run
 * @returns {{world: import('./chase-opening.mjs').Table, starved: import('./chase-opening.mjs').Table}} the tables
 */
export function collectOpenings({ burnIn = BURN_IN_TICKS, ...run }) {
    /** @type {Record<string, any>} */
    let c = {};
    runHeadless(run, (config, observer) => {
        c = createOpeningCollector(config, burnIn);
        return afterStart(c.before, observer, (world, approach) => observeOpeningTick(c, world, approach));
    });
    return { world: c.world, starved: c.starved };
}
