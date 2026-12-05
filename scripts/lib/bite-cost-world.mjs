// Feeds `bite-cost.mjs` from a running world, inside the chase-losers pass (`chase-losers-world.mjs` calls these where it reads and settles a
// hunter's life; a life is read only while the energy-ledger feed reads it, so the two cover the same ticks). The per-tick diffs are taken
// against a snapshot after the physics phase (just before the feed phase, where recoils, bites and strike misses are booked).
// Jaws stamp convention: `noteJaws` in `js/sim/feeding.js` stamps `world.tick + 1` during the feed phase of the tick being stepped, and `step`
// then adds 1 to `world.tick`, so after the step a hunter had a body in its jaws this tick exactly when `jawsStamp[slot] === world.tick`.

import { OUTPUT_COUNT, OUTPUT_INDEX } from '../../js/sim/brain-layout.js';
import { createBiteGroup, createBiteTrack, foldBiteTrack, noteTick, resetBiteTrack } from './bite-cost.mjs';

/**
 * @param {Readonly<Record<string, any>>} config the world's config
 * @returns {Record<string, any>} the feed: the track, the pre-feed snapshots and the two groups
 */
export function createBiteCostFeed(config) {
    const slots = config.maxAgents;
    return {
        track: createBiteTrack(slots),
        costSnap: new Float64Array(slots),
        recoilSnap: new Float64Array(slots),
        starved: createBiteGroup(),
        lived: createBiteGroup(),
    };
}

/**
 * Snapshots the cumulative bite cost and recoil energy after the physics phase.
 * @param {Record<string, any>} f the feed
 * @param {Record<string, any>} world the world
 * @returns {void}
 */
export function snapshotBiteCostFeed(f, world) {
    f.costSnap.set(world.ledgerBiteCost);
    f.recoilSnap.set(world.recoilEnergyLife);
}

/**
 * Reads a live hunter's tick (call it only while the energy-ledger feed reads the slot). The first tick of a life counts as a tick with
 * no cost: its slot may have been recycled this tick, so the snapshot is not its own.
 * @param {Record<string, any>} f the feed
 * @param {Record<string, any>} world the world, after the step
 * @param {{slot: number, landed: boolean}} hunter the hunter's slot and whether a landed bite by it was found this tick
 * @returns {void}
 */
export function readBiteCostHunter(f, world, { slot, landed }) {
    const { sample } = f.track;
    const first = f.track.seen[slot] === 0;
    f.track.seen[slot] = 1;
    sample.age = world.ageTicks[slot];
    sample.total = first ? 0 : world.ledgerBiteCost[slot] - f.costSnap[slot];
    sample.recoil = first ? 0 : world.recoilEnergyLife[slot] - f.recoilSnap[slot];
    sample.landed = landed;
    sample.empty = world.outputs[slot * OUTPUT_COUNT + OUTPUT_INDEX.BITE] > 0 && world.jawsStamp[slot] !== world.tick;
    noteTick(f.track, slot);
}

/**
 * Settles a read life into a group (the caller checks that the life was read).
 * @param {Record<string, any>} f the feed
 * @param {number} slot the settled life's slot
 * @param {'starved' | 'lived'} group where it goes
 * @returns {void}
 */
export function settleBiteCost(f, slot, group) {
    foldBiteTrack(f[group], f.track, slot);
}

/**
 * @param {Record<string, any>} f the feed
 * @param {number} slot a slot whose life ended or began
 * @returns {void}
 */
export function clearBiteCostSlot(f, slot) {
    resetBiteTrack(f.track, slot);
}
