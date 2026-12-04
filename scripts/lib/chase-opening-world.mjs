// Feeds `chase-opening.mjs` from a running world, as `starved-hunters-world.mjs` does (same headless, deterministic run). A chance tick
// is a live hunter, after burn-in, that was not in a chase when the tick began and has prey on a ray; it opens a chase when the
// approach scene's `openedTick` for its slot is this tick. "Not in a chase when the tick began" is the scene's phase after the previous
// tick's feed (`before`): the scene advances inside the feed, so the phase read after it already holds this tick's opening.

import { preyInView } from '../../js/evo/scene-search.js';
import { BURN_IN_TICKS } from '../../js/sim/burn-in.js';
import { EVENT, EVENT_STRIDE, EVENT_TYPE, DEATH_CAUSE, readEvents } from '../../js/sim/events.js';
import { runHeadless } from './starved-hunters-world.mjs';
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
    const events = world.events;
    const d = events.data;
    for (let i = 0; i < readEvents(events); i++) {
        const o = i * EVENT_STRIDE;
        if (d[o] === EVENT_TYPE.AGENT_DIED) {
            const slot = d[o + EVENT.AGENT_DIED.SLOT];
            const hunter = world.huntBySpec[d[o + EVENT.AGENT_DIED.SPEC]] === 1;
            if (hunter && d[o + EVENT.AGENT_DIED.CAUSE] === DEATH_CAUSE.STARVED && world.tick >= c.burnIn) {
                foldRing(c.rings, slot, c.starved);
            }
            resetOpeningSlot(c.rings, slot);
        } else if (d[o] === EVENT_TYPE.AGENT_BORN) {
            const slot = d[o + EVENT.AGENT_BORN.SLOT];
            resetOpeningSlot(c.rings, slot);
            c.before[slot] = IDLE;
        }
    }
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
    /** @type {number} */
    let flag = FLAG.NONE;
    let cell = 0;
    if (c.before[slot] === IDLE) {
        const opened = approach.phase[slot] !== IDLE && approach.openedTick[slot] === world.tick;
        if (opened || preyInView(world, slot)) {
            cell = cellOfSlot(world, slot);
            flag = opened ? FLAG.OPENED : FLAG.CHANCE;
            addChance(c.world, cell, opened);
        }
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
export function observeOpeningTick(c, world, approach) {
    handleEvents(c, world);
    const read = world.tick >= c.burnIn;
    for (let slot = 0; slot < world.alive.length; slot++) {
        const live = world.alive[slot] === 1 && world.huntBySpec[world.spec[slot]] === 1;
        if (live && read) {
            readHunter(c, world, approach, slot);
        } else if (!live) {
            resetOpeningSlot(c.rings, slot);
        }
        c.before[slot] = approach.phase[slot];
    }
}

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
        const approach = observer.scenes.approach;
        c.before.set(approach.phase);
        let first = true;
        return (world) => {
            if (first) {
                first = false;
                return;
            }
            observeOpeningTick(c, world, approach);
        };
    });
    return { world: c.world, starved: c.starved };
}
