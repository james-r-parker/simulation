// How a hunter searches (E284): how often prey is in sight and how far a hunter travels, read against the forager. The user's guess
// was that hunters are very often out of sight of prey and do not travel far; nothing measured either part. After
// `BURN_IN_TICKS`, each tick, for every alive agent whose specialisation has `canHunt` (a hunter) and every alive forager:
//
// - the prey view: whether any ray carries a prey hit (`world.inputs`, the `CH_PREY` value of a ray row, the same raw input the
//   brain's prey channel pools). A hunter's ticks and the ticks with prey in view give `eval.hunter_prey_view_share`; the ticks
//   between the end of one sighting and the start of the next (the unseen run, closed only when a later sighting opens, so a
//   run still open at death or at the end is not counted) go into a 1-tick histogram capped at `GAP_CAP`: `eval.hunter_prey_gap_p50`
//   and `eval.hunter_prey_gap_p90`, the centre of the bin the quantile falls in (the cap for an overflow).
// - the path: a stretch of `STRETCH` alive ticks per agent. The path is the sum of per-tick centre moves, the range the straight
//   distance from the stretch's first position to its last (the sim's plane does not wrap: walls bounce, `physics.js`, so no
//   wrap handling), so a circler reads a low range against a high path. Each completed stretch files one reading, in 10 px bins
//   capped at `PATH_CAP` px: `eval.hunter_travel_per_1k`, `eval.hunter_range_per_1k` and the forager's two, each the median of
//   the stretches. A slot that dies, is freed or changes group starts over; a part stretch is dropped.
//
// Detectors only, never fitness. Nothing is allocated per tick.

import { EVENT } from '../sim/events.js';
import { CH_PREY, RAY_CHANNELS } from '../sim/brain-layout.js';
import { SPEC } from '../sim/specs.js';
import { BURN_IN_TICKS } from './burn-in.js';
import { none, ok } from './metrics-stats.js';
import { addReading, histogram } from './scene-escort.js';

/** Alive ticks per path stretch (the "per 1k" of the metric names). */
export const STRETCH = 1000;
/** The gap histogram's cap in ticks (1 tick bins); a longer gap lands in the overflow bin and reads as the cap. */
export const GAP_CAP = 3000;
/** The path and range histograms' bin width and cap in px; a reading at or above the cap lands in the overflow bin. */
export const PATH_BIN = 10;
export const PATH_CAP = 20000;

const HUNTING = 1;
const GRAZING = 2;
const NO_HUNTER = 'no alive hunter after burn-in';
const NO_STRETCH = ['hunter', 'forager'].map((g) => `no alive ${g} completed a 1000 tick stretch after burn-in`);

/** @param {number} dx @param {number} dy @returns {number} the length of the vector (`Math.hypot` is not bit-exact across engines) */
const dist = (dx, dy) => Math.sqrt(dx * dx + dy * dy);

/**
 * @param {Uint32Array} counts a histogram
 * @param {number} bin the bin width
 * @param {number} q the quantile in (0, 1]
 * @returns {number | null} the centre of the bin the `ceil(total * q)`-th reading falls in, or null when empty
 */
export function histogramQuantile(counts, bin, q) {
    let total = 0;
    for (let i = 0; i < counts.length; i++) {
        total += counts[i];
    }
    if (total === 0) {
        return null;
    }
    const target = Math.max(1, Math.ceil(total * q));
    let at = 0;
    let seen = counts[0];
    while (seen < target) {
        at += 1;
        seen += counts[at];
    }
    return (at + 0.5) * bin;
}

/**
 * @param {Readonly<Record<string, any>>} config the world's config (`maxAgents`)
 * @returns {Record<string, any>} an empty search scene: per slot the group, last and stretch-start positions, stretch path and
 *   count and the sighting state; per group the path and range histograms; the hunters' gap histogram and view counts
 */
export function createSearchScene(config) {
    const n = config.maxAgents;
    return {
        group: new Uint8Array(n),
        prevX: new Float64Array(n),
        prevY: new Float64Array(n),
        startX: new Float64Array(n),
        startY: new Float64Array(n),
        path: new Float64Array(n),
        count: new Uint16Array(n),
        had: new Uint8Array(n),
        unseen: new Uint32Array(n),
        travel: [histogram(PATH_BIN, PATH_CAP), histogram(PATH_BIN, PATH_CAP)],
        range: [histogram(PATH_BIN, PATH_CAP), histogram(PATH_BIN, PATH_CAP)],
        gap: histogram(1, GAP_CAP),
        hunterTicks: 0,
        viewTicks: 0,
    };
}

/**
 * @param {Record<string, any>} world the world
 * @param {number} slot an alive slot
 * @returns {number} the group of the slot: `HUNTING`, `GRAZING` or 0
 */
function groupOf(world, slot) {
    const spec = world.spec[slot];
    if (world.huntBySpec[spec] === 1) {
        return HUNTING;
    }
    return spec === SPEC.FORAGER ? GRAZING : 0;
}

/**
 * @param {Record<string, any>} world the world
 * @param {number} slot an alive slot
 * @returns {boolean} whether any ray of the slot carries a prey hit
 */
function preyInView(world, slot) {
    const origin = slot * world.layout.rawInputCount + CH_PREY;
    for (let k = 0; k < world.config.rayCount; k++) {
        if (world.inputs[origin + k * RAY_CHANNELS] > 0) {
            return true;
        }
    }
    return false;
}

/**
 * Forgets a slot and starts it afresh at its position now (or leaves it untracked when it has no group).
 * @param {Record<string, any>} scene the search scene
 * @param {number} slot the slot
 * @param {number} group its group, 0 for none
 * @param {Record<string, any> | null} world the world, for the position
 * @returns {void}
 */
function restart(scene, slot, group, world) {
    scene.group[slot] = group;
    scene.path[slot] = 0;
    scene.count[slot] = 0;
    scene.had[slot] = 0;
    scene.unseen[slot] = 0;
    if (world !== null) {
        scene.prevX[slot] = scene.startX[slot] = world.x[slot];
        scene.prevY[slot] = scene.startY[slot] = world.y[slot];
    }
}

/**
 * Counts one hunter tick of prey view and closes or extends the unseen run.
 * @param {Record<string, any>} scene the search scene
 * @param {Record<string, any>} world the world
 * @param {number} slot the hunter's slot
 * @returns {void}
 */
function noteView(scene, world, slot) {
    scene.hunterTicks += 1;
    if (!preyInView(world, slot)) {
        scene.unseen[slot] += scene.had[slot];
        return;
    }
    scene.viewTicks += 1;
    if (scene.unseen[slot] > 0) {
        addReading(scene.gap, scene.unseen[slot], 1);
    }
    scene.unseen[slot] = 0;
    scene.had[slot] = 1;
}

/**
 * Adds one tick's move to the slot's stretch and files the stretch when it holds `STRETCH` ticks.
 * @param {Record<string, any>} scene the search scene
 * @param {Record<string, any>} world the world
 * @param {number} slot the slot
 * @param {number} group its group
 * @returns {void}
 */
function noteMove(scene, world, slot, group) {
    const x = world.x[slot];
    const y = world.y[slot];
    scene.path[slot] += dist(x - scene.prevX[slot], y - scene.prevY[slot]);
    scene.prevX[slot] = x;
    scene.prevY[slot] = y;
    scene.count[slot] += 1;
    if (scene.count[slot] < STRETCH) {
        return;
    }
    addReading(scene.travel[group - 1], scene.path[slot], PATH_BIN);
    addReading(scene.range[group - 1], dist(x - scene.startX[slot], y - scene.startY[slot]), PATH_BIN);
    scene.path[slot] = 0;
    scene.count[slot] = 0;
    scene.startX[slot] = x;
    scene.startY[slot] = y;
}

/**
 * Advances the scene one tick; call it once per tick after the step. Nothing is read before burn-in.
 * @param {Record<string, any>} scene the search scene
 * @param {Record<string, any>} world the world after the step
 * @returns {void}
 */
export function tickSearch(scene, world) {
    if (world.tick < BURN_IN_TICKS) {
        return;
    }
    for (let s = 0; s < scene.group.length; s++) {
        if (world.alive[s] !== 1) {
            continue;
        }
        const group = groupOf(world, s);
        if (group !== scene.group[s]) {
            restart(scene, s, group, world);
            continue;
        }
        if (group === 0) {
            continue;
        }
        noteMove(scene, world, s, group);
        if (group === HUNTING) {
            noteView(scene, world, s);
        }
    }
}

/**
 * @param {Uint32Array[]} hist the two groups' histograms
 * @param {number} group 0 for the hunter, 1 for the forager
 * @returns {import('./metrics-stats.js').MetricResult} the median of the group's stretches, or none
 */
function medianOf(hist, group) {
    const m = histogramQuantile(hist[group], PATH_BIN, 0.5);
    return m === null ? none(NO_STRETCH[group]) : ok(m);
}

/**
 * @param {Record<string, any>} scene the search scene
 * @returns {import('./metrics-stats.js').MetricRecord} the seven readings
 */
export function searchMetrics(scene) {
    const g50 = histogramQuantile(scene.gap, 1, 0.5);
    const g90 = histogramQuantile(scene.gap, 1, 0.9);
    const noGap = 'no hunter sighting of prey ended and began again after burn-in';
    return {
        'eval.hunter_prey_view_share':
            scene.hunterTicks === 0 ? none(NO_HUNTER) : ok(scene.viewTicks / scene.hunterTicks),
        'eval.hunter_prey_gap_p50': g50 === null ? none(noGap) : ok(g50),
        'eval.hunter_prey_gap_p90': g90 === null ? none(noGap) : ok(g90),
        'eval.hunter_travel_per_1k': medianOf(scene.travel, 0),
        'eval.hunter_range_per_1k': medianOf(scene.range, 0),
        'eval.forager_travel_per_1k': medianOf(scene.travel, 1),
        'eval.forager_range_per_1k': medianOf(scene.range, 1),
    };
}

/** @type {import('./observer-detectors.js').Detector} */
export const searchDetector = {
    name: 'search',
    modules: ['js/evo/scene-search.js'],
    create: (config) => createSearchScene(config),
    onTick: (scene, world) => tickSearch(scene, world),
    on: {
        AGENT_DIED: (scene, world, o) => {
            restart(scene, world.events.data[o + EVENT.AGENT_DIED.SLOT], 0, null);
        },
    },
    onSlotFree: (scene, slot) => {
        restart(scene, slot, 0, null);
    },
    metrics: (scene) => searchMetrics(scene),
};
