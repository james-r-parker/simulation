// Search or wait (E285): where a hunter is, and who moved, when a long blind stretch ends. `scene-search.js` closes a hunter's
// blind stretch when prey comes into view; when the stretch was `LONG_STRETCH` ticks or more it calls `recordFind` here:
//
// - who moved: the hunter's displacement over the last `MOVE_TICKS` ticks against the sighted prey's over the same ticks, read
//   from a per-slot position ring written every tick for every alive slot. `eval.hunter_find_by_moving_share` is the share of
//   such endings, with a sighted prey that has `MOVE_TICKS` ticks of history, where the hunter moved farther than the prey.
//   The sim stores no hit identity for a ray, so the sighted prey is the nearest alive body the hunter could bite
//   (`couldBite`: role, kin, size) within the hunter's vision range, from any angle; a hit with no such body (a smoke decoy)
//   reads nothing for who moved.
// - where: the hunter's distance to the nearest living food patch centre at the ending, `eval.hunter_find_patch_distance`
//   (median), against the same distance at a random-time baseline, every `BASE_EVERY`-th tick for every alive hunter,
//   `eval.hunter_patch_distance`; and `eval.hunter_find_prey_in_patch_share`, the share of sightings whose prey stands inside a
//   living patch disc (`patchAt`, the control `eval.prey_in_patch_share` uses).
//
// Detectors only, never fitness. The ring and the histograms are made once; nothing is allocated per tick.

import { couldBite } from '../sim/bite-rule.js';
import { visionOf } from '../sim/traits.js';
import { none, ok } from './metrics-stats.js';
import { addReading, histogram } from './scene-escort.js';
import { patchAt } from './scene-patch.js';

/** Ticks over which the hunter's and the prey's displacements are compared. */
export const MOVE_TICKS = 50;
/** The baseline reads every alive hunter on ticks that are a multiple of this. */
export const BASE_EVERY = 10;
/** The patch-distance histograms' bin width and cap in px (the world's diagonal is under the cap). */
export const DIST_BIN = 25;
export const DIST_CAP = 16384;

const RING = MOVE_TICKS + 1;
const NO_FIND = 'no hunter blind stretch of 100 ticks or more ended after burn-in';
const NO_MOVE = 'no such ending had a sighted prey with enough history';
const NO_PATCH = 'no living food patch at a sampled tick';

/**
 * @param {number} slots the world's `maxAgents`
 * @returns {Record<string, any>} an empty find scene: the position ring and per slot the ticks recorded, the counts and histograms
 */
export function createFindScene(slots) {
    return {
        ringX: new Float64Array(RING * slots),
        ringY: new Float64Array(RING * slots),
        seen: new Uint16Array(slots),
        finds: 0,
        readable: 0,
        byMoving: 0,
        sighted: 0,
        preyInPatch: 0,
        findDist: histogram(DIST_BIN, DIST_CAP),
        baseDist: histogram(DIST_BIN, DIST_CAP),
    };
}

/**
 * @param {Record<string, any>} find the find scene
 * @param {number} slot the slot (a death or a slot free: its history is not the next body's)
 * @returns {void}
 */
export function resetFindSlot(find, slot) {
    find.seen[slot] = 0;
}

/**
 * Writes the tick's positions of every alive slot into the ring.
 * @param {Record<string, any>} find the find scene
 * @param {Record<string, any>} world the world after the step
 * @returns {void}
 */
export function recordPositions(find, world) {
    const at = world.tick % RING;
    for (let s = 0; s < find.seen.length; s++) {
        if (world.alive[s] !== 1) {
            find.seen[s] = 0;
            continue;
        }
        find.ringX[s * RING + at] = world.x[s];
        find.ringY[s * RING + at] = world.y[s];
        find.seen[s] = Math.min(RING, find.seen[s] + 1);
    }
}

/**
 * @param {Record<string, any>} find the find scene
 * @param {Record<string, any>} world the world
 * @param {number} slot an alive slot with a full ring
 * @returns {number} the slot's displacement over the last `MOVE_TICKS` ticks, in px
 */
function displacement(find, world, slot) {
    const old = slot * RING + ((world.tick - MOVE_TICKS) % RING);
    const dx = world.x[slot] - find.ringX[old];
    const dy = world.y[slot] - find.ringY[old];
    return Math.sqrt(dx * dx + dy * dy);
}

/**
 * @param {Record<string, any>} world the world
 * @param {number} x a position
 * @param {number} y a position
 * @returns {number} the distance to the nearest living food patch centre, or -1 when none lives
 */
export function patchDistance(world, x, y) {
    const { patchX, patchY } = world;
    let best = Infinity;
    for (let p = 0; p < patchX.length; p++) {
        if (world.patchAlive[p] === 1) {
            const dx = x - patchX[p];
            const dy = y - patchY[p];
            best = Math.min(best, dx * dx + dy * dy);
        }
    }
    return best === Infinity ? -1 : Math.sqrt(best);
}

/**
 * @param {Record<string, any>} world the world
 * @param {number} hunter the hunting slot
 * @returns {number} the nearest alive body the hunter could bite within its vision range, or -1
 */
export function sightedPrey(world, hunter) {
    const range = visionOf(world, hunter);
    let best = -1;
    let bestSq = range * range;
    for (let s = 0; s < world.alive.length; s++) {
        if (s === hunter || world.alive[s] !== 1 || !couldBite(world, hunter, s)) {
            continue;
        }
        const dx = world.x[s] - world.x[hunter];
        const dy = world.y[s] - world.y[hunter];
        if (dx * dx + dy * dy <= bestSq) {
            bestSq = dx * dx + dy * dy;
            best = s;
        }
    }
    return best;
}

/**
 * Reads one ending of a long blind stretch: prey has just come into view of `hunter`.
 * @param {Record<string, any>} find the find scene
 * @param {Record<string, any>} world the world
 * @param {number} hunter the hunter's slot
 * @returns {void}
 */
export function recordFind(find, world, hunter) {
    find.finds += 1;
    const d = patchDistance(world, world.x[hunter], world.y[hunter]);
    if (d >= 0) {
        addReading(find.findDist, d, DIST_BIN);
    }
    const prey = sightedPrey(world, hunter);
    if (prey < 0) {
        return;
    }
    find.sighted += 1;
    find.preyInPatch += patchAt(world, prey) >= 0 ? 1 : 0;
    if (find.seen[hunter] < RING || find.seen[prey] < RING) {
        return;
    }
    find.readable += 1;
    find.byMoving += displacement(find, world, hunter) > displacement(find, world, prey) ? 1 : 0;
}

/**
 * Samples every alive hunter's patch distance on a baseline tick.
 * @param {Record<string, any>} find the find scene
 * @param {Record<string, any>} world the world
 * @param {number} hunter an alive hunter's slot
 * @returns {void}
 */
export function sampleBaseline(find, world, hunter) {
    if (world.tick % BASE_EVERY !== 0) {
        return;
    }
    const d = patchDistance(world, world.x[hunter], world.y[hunter]);
    if (d >= 0) {
        addReading(find.baseDist, d, DIST_BIN);
    }
}

/**
 * @param {Uint32Array} counts a histogram
 * @returns {import('./metrics-stats.js').MetricResult} its median or none
 */
function medianOf(counts) {
    let total = 0;
    for (let i = 0; i < counts.length; i++) {
        total += counts[i];
    }
    if (total === 0) {
        return none(NO_PATCH);
    }
    let at = 0;
    let seen = counts[0];
    while (seen < Math.ceil(total / 2)) {
        at += 1;
        seen += counts[at];
    }
    return ok((at + 0.5) * DIST_BIN);
}

/**
 * @param {Record<string, any>} find the find scene
 * @returns {import('./metrics-stats.js').MetricRecord} the four readings
 */
export function findMetrics(find) {
    return {
        'eval.hunter_find_by_moving_share': find.readable === 0 ? none(NO_MOVE) : ok(find.byMoving / find.readable),
        'eval.hunter_find_patch_distance': find.finds === 0 ? none(NO_FIND) : medianOf(find.findDist),
        'eval.hunter_patch_distance': medianOf(find.baseDist),
        'eval.hunter_find_prey_in_patch_share':
            find.sighted === 0 ? none(NO_FIND) : ok(find.preyInPatch / find.sighted),
    };
}
