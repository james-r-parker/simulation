// Feeds `energy-ledger.mjs` from a running world, inside the chase-losers pass (`chase-losers-world.mjs` calls these at the points it
// settles a life). Only lives born at or after burn-in are read, so the birth energy and the age are whole. A life is settled the same
// way as the chase reading: starved (ledger to its last tick read) or lived (ledger to `juvenileTicks`). Energy is read at the end of the
// birth tick (after that tick's cost and feeding), the earliest the observer sees it; a starved hunter's ledger is the one read at the end of
// the tick before its death, because `freeAgent` zeroes the rows on the death tick.

import { createLedgerGroup, createTrack, foldBirth, foldTrack, readTrack, resetTrack } from './energy-ledger.mjs';

/**
 * @param {Readonly<Record<string, any>>} config the world's config
 * @param {number} burnIn the first birth tick read
 * @returns {Record<string, any>} the ledger feed: the track, the per-slot birth state and the two groups
 */
export function createLedgerFeed(config, burnIn) {
    const slots = config.maxAgents;
    return {
        burnIn,
        track: createTrack(slots),
        born: new Uint8Array(slots),
        read: new Uint8Array(slots),
        birthEnergy: new Float64Array(slots),
        birthSource: new Uint8Array(slots),
        starved: createLedgerGroup(),
        lived: createLedgerGroup(),
    };
}

/**
 * Notes that a slot was born this tick: its life is read only when it is at or after burn-in.
 * @param {Record<string, any>} f the feed
 * @param {Record<string, any>} world the world
 * @param {number} slot the born slot
 * @returns {void}
 */
export function noteLedgerBirth(f, world, slot) {
    resetTrack(f.track, slot);
    f.born[slot] = world.tick >= f.burnIn ? 1 : 0;
    f.read[slot] = 0;
}

/**
 * Reads a live hunter's tick: on the tick of its first read after a birth, its birth energy and source; then its ledger.
 * @param {Record<string, any>} f the feed
 * @param {Record<string, any>} world the world
 * @param {number} slot a live hunter's slot
 * @returns {void}
 */
export function readLedgerHunter(f, world, slot) {
    if (f.born[slot] === 1) {
        f.born[slot] = 0;
        f.read[slot] = 1;
        f.birthEnergy[slot] = world.energy[slot];
        f.birthSource[slot] = world.birthSource[slot];
    }
    if (f.read[slot] === 1) {
        readTrack(f.track, world, slot);
    }
}

/**
 * Settles a read life into a group, once.
 * @param {Record<string, any>} f the feed
 * @param {number} slot the settled life's slot
 * @param {'starved' | 'lived'} group where it goes
 * @returns {void}
 */
export function settleLedger(f, slot, group) {
    if (f.read[slot] !== 1) {
        return;
    }
    foldTrack(f[group], f.track, slot);
    foldBirth(f[group], { energy: f.birthEnergy[slot], source: f.birthSource[slot] });
    f.read[slot] = 0;
}

/**
 * @param {Record<string, any>} f the feed
 * @param {number} slot a slot whose life ended without settling, or that is not a hunter
 * @returns {void}
 */
export function clearLedgerSlot(f, slot) {
    f.born[slot] = 0;
    f.read[slot] = 0;
}
