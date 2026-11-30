// Search or wait (E285): where a hunter is, and who moved, when a long blind stretch ends. `scene-search.js` closes a hunter's
// blind stretch when prey comes into view; when the stretch was `LONG_STRETCH` ticks or more it calls `recordFind` here:
//
// - who moved: the hunter's displacement over the last `MOVE_TICKS` ticks against the sighted prey's over the same ticks, read
//   from a per-slot position ring written every tick for every alive slot. `eval.hunter_find_by_moving_share` is the share of
//   such endings, with a sighted prey that has `MOVE_TICKS` ticks of history, where the hunter moved farther than the prey.
//   The sighted prey is the body on the hunter's nearest prey ray (`rayHitSlot`, the ray's own hit); a prey ray with no
//   body (a smoke decoy) reads nothing for who moved. R5 (senses-and-motor.md) splits the same endings by the prey's kind,
//   `eval.hunter_find_by_moving_share.<kind>`, and reads `eval.hunter_find_prey_sprint_share`, the share of sightings
//   whose prey was sprinting (its `SPRINT` output above 0), which tells prey arriving fast from a hunter closing.
// - where: the hunter's distance to the nearest living food patch centre at the ending, `eval.hunter_find_patch_distance`
//   (median), against the same distance at a random-time baseline, every `BASE_EVERY`-th tick for every alive hunter,
//   `eval.hunter_patch_distance`; and `eval.hunter_find_prey_in_patch_share`, the share of sightings whose prey stands inside a
//   living patch disc (`patchAt`, the control `eval.prey_in_patch_share` uses).
//
// Detectors only, never fitness. The ring and the histograms are made once; nothing is allocated per tick.

import { CH_PREY, OUTPUT_COUNT, OUTPUT_INDEX, RAY_CHANNELS } from '../sim/brain-layout.js';
import { SPEC_COUNT, SPEC_NAMES } from '../sim/specs.js';
import { metricName } from './metric-registry/index.js';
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
const NO_SIGHTED = 'no such ending had a sighted prey';
/** The prey kinds the by-kind split reads: every specialisation but the predator. */
export const PREY_KINDS = Object.freeze(SPEC_NAMES.filter((name) => name !== 'predator'));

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
        sprinted: 0,
        preyInPatch: 0,
        readableBy: new Uint32Array(SPEC_COUNT),
        byMovingBy: new Uint32Array(SPEC_COUNT),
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
 * @param {Record<string, any>} world the world after its sense pass
 * @param {number} hunter the hunting slot
 * @returns {number} the alive body on the hunter's nearest prey ray (the highest `CH_PREY` proximity with a body in
 *   `rayHitSlot`), or -1 when no prey ray holds a body
 */
export function sightedPrey(world, hunter) {
    const rays = world.config.rayCount;
    const row = hunter * world.layout.rawInputCount + CH_PREY;
    let best = -1;
    let bestProx = 0;
    for (let k = 0; k < rays; k++) {
        const prox = world.inputs[row + k * RAY_CHANNELS];
        const body = world.rayHitSlot[hunter * rays + k];
        if (prox > bestProx && body >= 0 && world.alive[body] === 1) {
            bestProx = prox;
            best = body;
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
    find.sprinted += world.outputs[prey * OUTPUT_COUNT + OUTPUT_INDEX.SPRINT] > 0 ? 1 : 0;
    find.preyInPatch += patchAt(world, prey) >= 0 ? 1 : 0;
    if (find.seen[hunter] < RING || find.seen[prey] < RING) {
        return;
    }
    const moved = displacement(find, world, hunter) > displacement(find, world, prey) ? 1 : 0;
    find.readable += 1;
    find.byMoving += moved;
    find.readableBy[world.spec[prey]] += 1;
    find.byMovingBy[world.spec[prey]] += moved;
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
 * @returns {import('./metrics-stats.js').MetricRecord} the readings by prey kind
 */
function byKind(find) {
    /** @type {import('./metrics-stats.js').MetricRecord} */
    const out = {};
    for (const kind of PREY_KINDS) {
        const spec = SPEC_NAMES.indexOf(kind);
        const n = find.readableBy[spec];
        out[metricName('eval.hunter_find_by_moving_share', kind)] =
            n === 0 ? none(`no such ending had a sighted ${kind} with enough history`) : ok(find.byMovingBy[spec] / n);
    }
    return out;
}

/**
 * @param {Record<string, any>} find the find scene
 * @returns {import('./metrics-stats.js').MetricRecord} the readings
 */
export function findMetrics(find) {
    return {
        ...byKind(find),
        'eval.hunter_find_prey_sprint_share': find.sighted === 0 ? none(NO_SIGHTED) : ok(find.sprinted / find.sighted),
        'eval.hunter_find_by_moving_share': find.readable === 0 ? none(NO_MOVE) : ok(find.byMoving / find.readable),
        'eval.hunter_find_patch_distance': find.finds === 0 ? none(NO_FIND) : medianOf(find.findDist),
        'eval.hunter_patch_distance': medianOf(find.baseDist),
        'eval.hunter_find_prey_in_patch_share':
            find.sighted === 0 ? none(NO_FIND) : ok(find.preyInPatch / find.sighted),
    };
}
