// Feeds `starved-hunters.mjs` from a running world (the sim log holds neither per-tick prey on the rays nor carcass positions, so the
// diagnostic runs the world itself, deterministic from the seed and the config, as `scripts/replay.mjs` does, and reads it each
// tick without touching `js/sim`). Per tick it costs one scan of the food pool for carcasses and, per live hunter, one pass over them.

import { createObserver, observerPhases } from '../../js/evo/observer.js';
import { getPolicy, LIVE_POLICY } from '../../js/evo/policies/index.js';
import { preyInView } from '../../js/evo/scene-search.js';
import { BURN_IN_TICKS } from '../../js/sim/burn-in.js';
import { FOOD_KIND } from '../../js/sim/carcass.js';
import { createConfig } from '../../js/sim/config.js';
import { DEATH_CAUSE, EVENT, EVENT_STRIDE, EVENT_TYPE, readEvents } from '../../js/sim/events.js';
import { createSimLog } from '../../js/sim/log.js';
import { createRng, fork } from '../../js/sim/rng.js';
import { createWorld } from '../../js/sim/spawn.js';
import { step, STEP_PHASES } from '../../js/sim/step.js';
import { visionOf } from '../../js/sim/traits.js';
import { feedPolicy } from './feed-policy.mjs';
import { createRings, hunterRow, recordTick, resetSlot } from './starved-hunters.mjs';

/**
 * Collects the standing carcasses into the collector's arrays.
 * @param {Record<string, any>} c the collector
 * @param {Record<string, any>} world the world
 * @returns {void}
 */
function gatherCarcasses(c, world) {
    c.carcasses = 0;
    for (let food = 0; food < world.foodAlive.length; food++) {
        if (world.foodAlive[food] === 1 && world.foodKind[food] === FOOD_KIND.MEAT) {
            c.cx[c.carcasses] = world.foodX[food];
            c.cy[c.carcasses] = world.foodY[food];
            c.carcasses += 1;
        }
    }
}

/**
 * @param {Record<string, any>} c the collector
 * @param {Record<string, any>} world the world
 * @param {number} slot a live slot
 * @returns {number} the centre gap to the nearest carcass (`Infinity` for none)
 */
function nearestCarcass(c, world, slot) {
    let best = Infinity;
    for (let i = 0; i < c.carcasses; i++) {
        const dx = c.cx[i] - world.x[slot];
        const dy = c.cy[i] - world.y[slot];
        best = Math.min(best, dx * dx + dy * dy);
    }
    return Math.sqrt(best);
}

/**
 * @param {Readonly<Record<string, any>>} config the world's config
 * @param {{burnIn?: number}} [options] the first tick whose starvations are read (the chase record starts at `BURN_IN_TICKS`)
 * @returns {Record<string, any>} a collector: rings, the chases each slot resolved this life, the carcass scratch and the rows
 */
export function createCollector(config, { burnIn = BURN_IN_TICKS } = {}) {
    return {
        burnIn,
        rings: createRings(config.maxAgents),
        chases: Array.from({ length: config.maxAgents }, () => []),
        cx: new Float64Array(config.maxFood),
        cy: new Float64Array(config.maxFood),
        carcasses: 0,
        rows: /** @type {import('./starved-hunters.mjs').HunterRow[]} */ ([]),
    };
}

/**
 * Notes a resolved chase of a hunter (the chase record of `scene-approach.js`).
 * @param {Record<string, any>} c the collector
 * @param {Record<string, any>} world the world
 * @param {{slot: number, outcome: number, openedTick: number}} chase the record
 * @returns {void}
 */
export function noteChase(c, world, { slot, outcome, openedTick }) {
    c.chases[slot].push({ outcome, openedTick, tick: world.tick });
}

/**
 * Reads the tick just stepped: closes the lives that starved (from the rings up to the tick before), clears born slots, then adds
 * this tick for every live hunter.
 * @param {Record<string, any>} c the collector
 * @param {Record<string, any>} world the world, after the step and the observer's feed
 * @returns {void}
 */
export function observeTick(c, world) {
    const events = world.events;
    for (let i = 0; i < readEvents(events); i++) {
        const o = i * EVENT_STRIDE;
        if (events.data[o] === EVENT_TYPE.AGENT_DIED) {
            closeLife(c, world, o);
        }
    }
    for (let i = 0; i < readEvents(events); i++) {
        const o = i * EVENT_STRIDE;
        if (events.data[o] === EVENT_TYPE.AGENT_BORN) {
            const slot = events.data[o + EVENT.AGENT_BORN.SLOT];
            resetSlot(c.rings, slot);
            c.chases[slot].length = 0;
        }
    }
    gatherCarcasses(c, world);
    for (let slot = 0; slot < world.alive.length; slot++) {
        if (world.alive[slot] === 1 && world.huntBySpec[world.spec[slot]] === 1) {
            recordTick(c.rings, slot, preyInView(world, slot), nearestCarcass(c, world, slot));
        } else {
            resetSlot(c.rings, slot);
        }
    }
}

/**
 * @param {Record<string, any>} c the collector
 * @param {Record<string, any>} world the world
 * @param {number} o the offset of an `AGENT_DIED` record
 * @returns {void}
 */
function closeLife(c, world, o) {
    const d = world.events.data;
    const slot = d[o + EVENT.AGENT_DIED.SLOT];
    const hunter = world.huntBySpec[d[o + EVENT.AGENT_DIED.SPEC]] === 1;
    if (hunter && d[o + EVENT.AGENT_DIED.CAUSE] === DEATH_CAUSE.STARVED && world.tick >= c.burnIn) {
        const vision = visionOf(world, slot);
        c.rows.push(
            hunterRow(c.rings, slot, {
                genomeId: d[o + EVENT.AGENT_DIED.GENOME_ID],
                tick: world.tick,
                vision,
                chases: c.chases[slot],
            }),
        );
    }
    resetSlot(c.rings, slot);
    c.chases[slot].length = 0;
}

/**
 * Has the observer's approach scene tell the collector of each chase it resolves, besides the detectors it already tells.
 * @param {Record<string, any>} observer the observer
 * @param {Record<string, any>} c the collector
 * @param {typeof noteChase} [note] what to do with each chase (the sibling diagnostics keep their own record)
 * @returns {void}
 */
export function hookChases(observer, c, note = noteChase) {
    const approach = observer.scenes.approach;
    const linked = approach.onChase;
    approach.onChase = (/** @type {Record<string, any>} */ world, /** @type {any} */ chase) => {
        note(c, world, chase);
        linked?.(world, chase);
    };
}

/**
 * @param {Readonly<Record<string, (world: any, policy: any) => void>>} phases the observer's phase overrides
 * @param {((world: Record<string, any>) => void) | undefined} after what to call on the world after the physics phase (just before the feed phase)
 * @returns {Readonly<Record<string, (world: any, policy: any) => void>>} the overrides, with the physics phase calling `after`
 */
function withAfterPhysics(phases, after) {
    if (after === undefined) {
        return phases;
    }
    const base = phases.physics ?? STEP_PHASES.find((phase) => phase.name === 'physics')?.run;
    return Object.freeze({
        ...phases,
        physics(/** @type {any} */ world, /** @type {any} */ policy) {
            base?.(world, policy);
            after(world);
        },
    });
}

/**
 * Runs one seed headless, deterministic from the seed and the config, calling `onTick` on the world after the start and after each
 * step and the observer's feed (and its `afterPhysics`, when it has one, after each physics phase).
 * @param {{seed: number, ticks: number, configOverrides?: Record<string, any>, policy?: string}} options the run
 * @param {(config: Readonly<Record<string, any>>, observer: Record<string, any>) => ((world: Record<string, any>) => void) & {afterPhysics?: (world: Record<string, any>) => void}} start
 *   called once with the config and the observer; returns the per-tick reader
 * @returns {void}
 */
export function runHeadless({ seed, ticks, configOverrides = {}, policy = LIVE_POLICY }, start) {
    const config = createConfig({ ...configOverrides, seed });
    const observer = createObserver(config, fork(createRng(config.seed), 'eval'));
    const quiet = /** @type {unknown[]} */ ([]);
    const log = createSimLog(quiet.push.bind(quiet), { level: 'error' });
    const full = getPolicy(policy).create({ config, log, observer });
    const run = { policy: full, observer };
    const world = createWorld(config, full.brain);
    const onTick = start(config, observer);
    const phases = withAfterPhysics(observerPhases(observer), onTick.afterPhysics);
    feedPolicy(run, world);
    onTick(world);
    for (let t = 0; t < ticks; t++) {
        step(world, full.brain, phases);
        feedPolicy(run, world);
        onTick(world);
    }
}

/**
 * Runs one seed headless and returns the starved hunters' rows.
 * @param {{seed: number, ticks: number, configOverrides?: Record<string, any>, policy?: string, burnIn?: number}} options the run
 * @returns {import('./starved-hunters.mjs').HunterRow[]} one row per hunter that starved at or after `burnIn`
 */
export function collectStarved({ burnIn = BURN_IN_TICKS, ...run }) {
    /** @type {Record<string, any>} */
    let c = {};
    runHeadless(run, (config, observer) => {
        c = createCollector(config, { burnIn });
        hookChases(observer, c);
        return (world) => observeTick(c, world);
    });
    return c.rows;
}

/**
 * Calls back for each death and birth of the tick just stepped.
 * @param {Record<string, any>} world the world
 * @param {(slot: number, hunter: boolean, cause: number) => void} onDied a death: the slot, whether it was a hunter and its cause
 * @param {(slot: number) => void} onBorn a birth: the slot
 * @returns {void}
 */
export function forEachLifeEvent(world, onDied, onBorn) {
    const events = world.events;
    const d = events.data;
    for (let i = 0; i < readEvents(events); i++) {
        const o = i * EVENT_STRIDE;
        if (d[o] === EVENT_TYPE.AGENT_DIED) {
            onDied(
                d[o + EVENT.AGENT_DIED.SLOT],
                world.huntBySpec[d[o + EVENT.AGENT_DIED.SPEC]] === 1,
                d[o + EVENT.AGENT_DIED.CAUSE],
            );
        } else if (d[o] === EVENT_TYPE.AGENT_BORN) {
            onBorn(d[o + EVENT.AGENT_BORN.SLOT]);
        }
    }
}

/**
 * The per-tick reader of a sibling diagnostic: skips the call after the start (the world as created) and passes each later tick on.
 * @param {Uint8Array} before the scene phase per slot, set here to the phase at the start
 * @param {Record<string, any>} observer the observer
 * @param {(world: Record<string, any>, approach: any) => void} observe the tick reader
 * @returns {(world: Record<string, any>) => void} the reader `runHeadless` calls
 */
export function afterStart(before, observer, observe) {
    const approach = observer.scenes.approach;
    before.set(approach.phase);
    let first = true;
    return (world) => {
        if (first) {
            first = false;
            return;
        }
        observe(world, approach);
    };
}

/**
 * Reads the tick just stepped for a sibling diagnostic's collector `c` (with `burnIn`, `before` and the three steps below): handles
 * the tick's deaths and births, then visits every slot: `readHunter` for a live hunter once `burnIn` is reached, `clearSlot` for a
 * slot that is not one; every slot's `before` then takes the approach scene's phase.
 * @param {Record<string, any>} c the collector, holding `handleEvents(c, world)`, `readHunter(c, world, approach, slot)` and `clearSlot(c, slot)`
 * @param {Record<string, any>} world the world, after the step and the observer's feed
 * @param {{phase: Uint8Array}} approach the observer's approach scene
 * @returns {void}
 */
export function observeScan(c, world, approach) {
    c.handleEvents(c, world);
    const reading = world.tick >= c.burnIn;
    for (let slot = 0; slot < world.alive.length; slot++) {
        const live = world.alive[slot] === 1 && world.huntBySpec[world.spec[slot]] === 1;
        if (live && reading) {
            c.readHunter(c, world, approach, slot);
        } else if (!live) {
            c.clearSlot(c, slot);
        }
        c.before[slot] = approach.phase[slot];
    }
}
