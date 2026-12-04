// How a hunter searches (E284): how often prey is in sight and how far a hunter travels, read against the forager. The user's guess
// was that hunters are very often out of sight of prey and do not travel far; nothing measured either part. After
// `BURN_IN_TICKS`, each tick, for every alive agent whose specialisation has `canHunt` (a hunter) and every alive forager:
//
// - the prey view: whether any ray carries a prey hit (`world.inputs`, the `CH_PREY` value of a ray row, the same raw input the
//   brain's prey channel pools). A hunter's ticks and the ticks with prey in view give `eval.hunter_prey_view_share`; the ticks
//   the rest are blind. A blind stretch is a run of consecutive hunter ticks with no prey on any ray; it closes when prey comes
//   into view, when the hunter dies, its slot is freed or it changes group, or at the end of the run (an open stretch is closed
//   there, in `searchMetrics`: dropping it would bias long stretches out). The stretch's length L enters a 1-tick histogram with
//   weight L (time-weighted, so each blind tick reads the length of the stretch it sits in, and one-tick ray flicker does not
//   dominate), in 1-tick bins up to `FINE_TO` ticks and `COARSE_BIN`-tick bins beyond, up to the run's length (`runTicks`, or `DEFAULT_RUN` when it is not given), so no stretch the run can hold overflows: `eval.hunter_blind_stretch_p50`
//   and `_p90`, the centre of the bin the quantile falls in. `eval.hunter_blind_long_share` is the share of hunter ticks inside a
//   stretch of `LONG_STRETCH` ticks or more. The stretch before a hunter's first sighting counts, from the tick it is tracked.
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
import {
    createFindScene,
    findMetrics,
    recordFind,
    recordPositions,
    resetFindSlot,
    sampleBaseline,
} from './scene-search-find.js';

/** Alive ticks per path stretch (the "per 1k" of the metric names). */
export const STRETCH = 1000;
/** The blind-stretch histogram: 1-tick bins below `FINE_TO` ticks (the median is exact there), `COARSE_BIN`-tick bins from it up. */
export const FINE_TO = 1000;
export const COARSE_BIN = 50;
/** The run length the stretch histogram spans when the detector is created without one. */
export const DEFAULT_RUN = 200000;
/** A blind stretch of this many ticks or more is long. */
export const LONG_STRETCH = 100;
/** The path and range histograms' bin width and cap in px; a reading at or above the cap lands in the overflow bin. */
export const PATH_BIN = 10;
export const PATH_CAP = 20000;

const HUNTING = 1;
const GRAZING = 2;
const NO_HUNTER = 'no alive hunter after burn-in';
const NO_BLIND = 'no alive hunter tick without prey in view after burn-in';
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
 * @param {{runTicks?: number}} [context] the run length in ticks, which sizes the stretch histogram
 * @returns {Record<string, any>} an empty search scene: per slot the group, last and stretch-start positions, stretch path and
 *   count and the sighting state; per group the path and range histograms; the hunters' time-weighted blind-stretch histogram, the ticks in long stretches and the view counts
 */
export function createSearchScene(config, { runTicks = DEFAULT_RUN } = {}) {
    const n = config.maxAgents;
    return {
        group: new Uint8Array(n),
        prevX: new Float64Array(n),
        prevY: new Float64Array(n),
        startX: new Float64Array(n),
        startY: new Float64Array(n),
        path: new Float64Array(n),
        count: new Uint16Array(n),
        unseen: new Uint32Array(n),
        travel: [histogram(PATH_BIN, PATH_CAP), histogram(PATH_BIN, PATH_CAP)],
        range: [histogram(PATH_BIN, PATH_CAP), histogram(PATH_BIN, PATH_CAP)],
        gap: new Uint32Array(stretchBin(Math.max(runTicks, FINE_TO), Infinity) + 1),
        longTicks: 0,
        hunterTicks: 0,
        viewTicks: 0,
        find: createFindScene(n),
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
export function preyInView(world, slot) {
    const origin = slot * world.layout.rawInputCount + CH_PREY;
    for (let k = 0; k < world.config.rayCount; k++) {
        if (world.inputs[origin + k * RAY_CHANNELS] > 0) {
            return true;
        }
    }
    return false;
}

/**
 * @param {number} length a blind stretch's length in ticks
 * @param {number} last the last bin's index (`Infinity` for none)
 * @returns {number} its bin: the length itself below `FINE_TO`, then one bin per `COARSE_BIN` ticks, clamped to the last
 */
function stretchBin(length, last) {
    const bin = length < FINE_TO ? length : FINE_TO + Math.floor((length - FINE_TO) / COARSE_BIN);
    return Math.min(last, bin);
}

/**
 * @param {number} bin a stretch bin
 * @returns {number} the centre of the bin in ticks
 */
const stretchCentre = (bin) => (bin < FINE_TO ? bin + 0.5 : FINE_TO + (bin - FINE_TO) * COARSE_BIN + COARSE_BIN / 2);

/**
 * Files a closed blind stretch of `length` ticks, weighted by its length.
 * @param {Record<string, any>} scene the search scene
 * @param {number} length the stretch's length in ticks (0 files nothing)
 * @returns {void}
 */
function closeStretch(scene, length) {
    if (length === 0) {
        return;
    }
    scene.gap[stretchBin(length, scene.gap.length - 1)] += length;
    if (length >= LONG_STRETCH) {
        scene.longTicks += length;
    }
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
    if (world === null) {
        resetFindSlot(scene.find, slot);
    }
    if (scene.group[slot] === HUNTING) {
        closeStretch(scene, scene.unseen[slot]);
    }
    scene.group[slot] = group;
    scene.path[slot] = 0;
    scene.count[slot] = 0;
    scene.unseen[slot] = 0;
    if (world !== null) {
        scene.prevX[slot] = scene.startX[slot] = world.x[slot];
        scene.prevY[slot] = scene.startY[slot] = world.y[slot];
    }
}

/**
 * Counts one hunter tick of prey view and closes or extends the blind stretch.
 * @param {Record<string, any>} scene the search scene
 * @param {Record<string, any>} world the world
 * @param {number} slot the hunter's slot
 * @returns {void}
 */
function noteView(scene, world, slot) {
    scene.hunterTicks += 1;
    if (!preyInView(world, slot)) {
        scene.unseen[slot] += 1;
        return;
    }
    scene.viewTicks += 1;
    if (scene.unseen[slot] >= LONG_STRETCH) {
        recordFind(scene.find, world, slot);
    }
    closeStretch(scene, scene.unseen[slot]);
    scene.unseen[slot] = 0;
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
    recordPositions(scene.find, world);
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
            sampleBaseline(scene.find, world, s);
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
 * @param {Uint32Array} gap the time-weighted stretch histogram
 * @param {number} q the quantile
 * @returns {number | null} the centre of the bin the quantile falls in, or null when empty
 */
function stretchQuantile(gap, q) {
    const at = histogramQuantile(gap, 1, q);
    return at === null ? null : stretchCentre(Math.floor(at));
}

/**
 * @param {Record<string, any>} scene the search scene
 * @returns {import('./metrics-stats.js').MetricRecord} the twelve readings
 */
export function searchMetrics(scene) {
    const gap = new Uint32Array(scene.gap);
    let longTicks = scene.longTicks;
    for (let s = 0; s < scene.group.length; s++) {
        const open = scene.group[s] === HUNTING ? scene.unseen[s] : 0;
        if (open > 0) {
            gap[stretchBin(open, gap.length - 1)] += open;
            longTicks += open >= LONG_STRETCH ? open : 0;
        }
    }
    const b50 = stretchQuantile(gap, 0.5);
    const b90 = stretchQuantile(gap, 0.9);
    return {
        'eval.hunter_prey_view_share':
            scene.hunterTicks === 0 ? none(NO_HUNTER) : ok(scene.viewTicks / scene.hunterTicks),
        'eval.hunter_blind_stretch_p50': b50 === null ? none(NO_BLIND) : ok(b50),
        'eval.hunter_blind_stretch_p90': b90 === null ? none(NO_BLIND) : ok(b90),
        'eval.hunter_blind_long_share': scene.hunterTicks === 0 ? none(NO_HUNTER) : ok(longTicks / scene.hunterTicks),
        'eval.hunter_travel_per_1k': medianOf(scene.travel, 0),
        'eval.hunter_range_per_1k': medianOf(scene.range, 0),
        'eval.forager_travel_per_1k': medianOf(scene.travel, 1),
        'eval.forager_range_per_1k': medianOf(scene.range, 1),
        ...findMetrics(scene.find),
    };
}

/** @type {import('./observer-detectors.js').Detector} */
export const searchDetector = {
    name: 'search',
    modules: ['js/evo/scene-search.js', 'js/evo/scene-search-find.js'],
    create: (config, context) => createSearchScene(config, context),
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
