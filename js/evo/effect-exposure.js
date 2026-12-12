// The exposure reducer (docs/designs/status-effects.md, "Exposure and interaction checks"): reduces the hearings of calls, the
// rally stacks they raise and the bodies of each tick to counts with their own denominators, so a low `eval.rally_bite_share`
// can be told apart as too few calls, calls that raise nothing, or rallies that do not pay. A diagnostic beside
// `scene-effects.js`, whose statistics it leaves alone: never fitness and no metric. Reads the world, writes nothing of it.

import { EFFECT, EFFECT_INDEX, SYSTEM, effectFactor } from '../sim/effects.js';
import { HEARD, HUNT_FROM } from '../sim/effect-hear.js';
import { EVENT, EVENT_STRIDE, EVENT_TICK, EVENT_TYPE, readEvents } from '../sim/events.js';
import { SHARED } from './scene-effects.js';

/** The open episodes a run can hold at once by default: one per slot of the largest world. */
export const EPISODE_CAPACITY = 4096;

/**
 * The effects that read another's stacks, so a stack that moves no lane of its own may still move one of theirs.
 * @type {Readonly<Record<string, readonly string[]>>}
 */
const READ_BY = Object.freeze({ alert: ['alertGrazing'] });

/**
 * @typedef {object} CallCounts the hearings of one kind of call
 * @property {number} calls the calls made
 * @property {number} listens unique caller, hearer and tick triples in range, over every tick the calls last
 * @property {number} repeats the visits beyond the first of a triple (the hash lists a body in each cell it covers)
 * @property {number} inRange the hearers in range on the tick a call starts, the only tick it can give a stack
 * @property {number} loud of `inRange`, those at or above `hearThreshold`
 * @property {number} off of `loud`, those not judged because the call effects have no strength
 * @property {number} eligible of `loud`, the bodies the call raises its effect on (for a hunt call, a kin hunter)
 * @property {number} applied of `eligible`, the stacks gained
 * @property {number} capped of `eligible`, the raises refused at the cap
 */

/**
 * @typedef {object} EpisodeCounts the rally episodes: one a hunter, from its first stack until its last expires
 * @property {number} stacks the stacks gained, which an episode may hold several of
 * @property {number} arrivals the episodes begun: the sum of the six ends below
 * @property {number} gained with a positive bite gain while rallied, counted once
 * @property {number} noGain expired without one
 * @property {number} died whose hunter died first, its slot left free
 * @property {number} replaced whose hunter died first, its slot already holding another body
 * @property {number} open still running when the run ended
 * @property {number} dropped not followed, for want of room
 */

/**
 * @typedef {object} Hearing one visit of a live call to a body in range
 * @property {number} tick the tick
 * @property {number} caller the calling slot
 * @property {number} hearer the hearing slot
 * @property {'hunt' | 'alarm'} kind the call
 * @property {boolean} starts whether the call starts this tick
 * @property {number} result a `HEARD` code
 */

/** @returns {CallCounts} zeroed counts */
const callCounts = () => ({
    calls: 0,
    listens: 0,
    repeats: 0,
    inRange: 0,
    loud: 0,
    off: 0,
    eligible: 0,
    applied: 0,
    capped: 0,
});

/**
 * @param {{seed: number, from?: number, capacity?: number, emit?: (event: Record<string, any>) => void}} options the seed, the
 *   first tick counted (0), the episodes followed at once and where `effects.overflow` goes
 * @returns {Record<string, any>} an empty reducer
 */
export function createExposure({ seed, from = 0, capacity = EPISODE_CAPACITY, emit = () => {} }) {
    return {
        seed,
        from,
        capacity,
        emit,
        overflow: /** @type {Record<string, any> | null} */ (null),
        calls: { hunt: callCounts(), alarm: callCounts() },
        seenAt: -1,
        seen: new Set(),
        episodes: { stacks: 0, arrivals: 0, gained: 0, noGain: 0, died: 0, replaced: 0, open: 0, dropped: 0 },
        rows: /** @type {{slot: number, genome: number, gain: number, gained: boolean}[]} */ ([]),
        bodyTicks: 0,
        effects: Object.fromEntries(SHARED.map((name) => [name, { stackTicks: 0, changedTicks: 0 }])),
    };
}

/**
 * Counts a call made.
 * @param {Record<string, any>} exposure the reducer
 * @param {'hunt' | 'alarm'} kind the call
 * @param {number} tick the tick
 * @returns {void}
 */
export function noteCallMade(exposure, kind, tick) {
    if (tick >= exposure.from) {
        exposure.calls[kind].calls += 1;
    }
}

/**
 * @param {Record<string, any>} exposure the reducer
 * @param {Hearing} hearing the visit
 * @returns {boolean} whether this caller, hearer and kind of call was already seen this tick; notes it when not
 */
function seenThisTick(exposure, { tick, caller, hearer, kind }) {
    if (exposure.seenAt !== tick) {
        exposure.seenAt = tick;
        exposure.seen.clear();
    }
    const key = `${kind}:${caller}:${hearer}`;
    const seen = exposure.seen.has(key);
    exposure.seen.add(key);
    return seen;
}

/**
 * Counts one visit of a live call to a body in range: once a triple, and through the raise only on the call's first tick.
 * @param {Record<string, any>} exposure the reducer
 * @param {Hearing} hearing the visit
 * @returns {void}
 */
export function noteHearing(exposure, hearing) {
    if (hearing.tick < exposure.from) {
        return;
    }
    const counts = exposure.calls[hearing.kind];
    if (seenThisTick(exposure, hearing)) {
        counts.repeats += 1;
        return;
    }
    counts.listens += 1;
    if (!hearing.starts) {
        return;
    }
    const { result } = hearing;
    counts.inRange += 1;
    counts.loud += result === HEARD.FAINT ? 0 : 1;
    counts.off += result === HEARD.OFF ? 1 : 0;
    counts.applied += result === HEARD.GAINED ? 1 : 0;
    counts.capped += result === HEARD.CAPPED ? 1 : 0;
    counts.eligible += result === HEARD.GAINED || result === HEARD.CAPPED ? 1 : 0;
}

/**
 * @param {Record<string, any>} world the world
 * @param {number} slot a hunter's slot
 * @returns {number} the energy its bites have gained in its life; the sim books a killing bite as kill energy, so both count
 */
const biteGain = (world, slot) => world.ledgerBiteGain[slot] + world.ledgerKillEnergy[slot];

/**
 * Drops an arrival there is no room for. The first one marks the reading invalid and says so.
 * @param {Record<string, any>} exposure the reducer
 * @param {number} tick the tick
 * @returns {void}
 */
function drop(exposure, tick) {
    exposure.episodes.dropped += 1;
    if (exposure.overflow === null) {
        exposure.overflow = { event: 'effects.overflow', seed: exposure.seed, tick, capacity: exposure.capacity };
        exposure.emit(exposure.overflow);
    }
}

/**
 * Notes a rally stack gained, in the phase it is gained in (before this tick's bites): it joins the hunter's open episode, or
 * begins one.
 * @param {Record<string, any>} exposure the reducer
 * @param {Record<string, any>} world the world
 * @param {number} slot the rallied hunter
 * @returns {void}
 */
export function noteRallied(exposure, world, slot) {
    if (world.tick < exposure.from) {
        return;
    }
    const { episodes, rows } = exposure;
    const genome = world.genomeId[slot];
    episodes.stacks += 1;
    if (rows.some((/** @type {any} */ row) => row.slot === slot && row.genome === genome)) {
        return;
    }
    episodes.arrivals += 1;
    if (rows.length >= exposure.capacity) {
        drop(exposure, world.tick);
        return;
    }
    rows.push({ slot, genome, gain: biteGain(world, slot), gained: false });
}

/**
 * Notes what a hunter's bites had gained when it died, since its slot is zeroed before the tick ends: a hunter that bites
 * while rallied and dies on the same tick did gain.
 * @param {Record<string, any>} exposure the reducer
 * @param {number} genome the dead hunter's genome id
 * @param {number} gain its life's bite gain and kill energy
 * @returns {void}
 */
export function noteHunterDied(exposure, genome, gain) {
    for (const row of exposure.rows) {
        row.gained ||= row.genome === genome && gain > row.gain;
    }
}

/**
 * @param {Record<string, any>} world the world after a step
 * @param {{slot: number, genome: number, gain: number, gained: boolean}} row an open episode, its `gained` brought up to date
 * @returns {'died' | 'replaced' | 'noGain' | null} how it ended this tick, null while it runs
 */
function endOf(world, row) {
    const { slot } = row;
    if (world.alive[slot] !== 1) {
        return 'died';
    }
    if (world.genomeId[slot] !== row.genome) {
        return 'replaced';
    }
    row.gained ||= biteGain(world, slot) > row.gain;
    return world.effectStacks[SYSTEM.rowOf[EFFECT.RALLIED]][slot] > 0 ? null : 'noGain';
}

/**
 * Ends the episodes whose hunter is gone or whose last stack expired. One with a bite gain counts as `gained` however it ends.
 * @param {Record<string, any>} exposure the reducer
 * @param {Record<string, any>} world the world after a step
 * @returns {void}
 */
function settle(exposure, world) {
    exposure.rows = exposure.rows.filter((/** @type {any} */ row) => {
        const end = endOf(world, row);
        if (end !== null) {
            exposure.episodes[row.gained ? 'gained' : end] += 1;
        }
        return end === null;
    });
}

/**
 * @param {Record<string, any>} world the world
 * @param {number} slot an alive slot
 * @param {string} name an effect
 * @returns {boolean} whether the effect changes the body now: a lane it scales is not multiplied by exactly 1, or it closes a gate
 */
function changesBody(world, slot, name) {
    const effect = EFFECT_INDEX[name];
    const { scales, gates } = SYSTEM.list[effect];
    return gates.length > 0 || scales.some(({ lane }) => effectFactor(world, slot, effect, lane) !== 1);
}

/**
 * Counts one alive body: the stored effects it holds a stack of, and those that change it.
 * @param {Record<string, any>} exposure the reducer
 * @param {Record<string, any>} world the world
 * @param {number} slot an alive slot
 * @returns {void}
 */
function countBody(exposure, world, slot) {
    exposure.bodyTicks += 1;
    for (const name of SHARED) {
        if (world[`effect.${name}.stacks`][slot] > 0) {
            const readers = [name, ...(READ_BY[name] ?? [])];
            exposure.effects[name].stackTicks += 1;
            exposure.effects[name].changedTicks += readers.some((reader) => changesBody(world, slot, reader)) ? 1 : 0;
        }
    }
}

/**
 * Reduces the world after a step: ends episodes, then counts the bodies.
 * @param {Record<string, any>} exposure the reducer
 * @param {Record<string, any>} world the world after a step
 * @returns {void}
 */
export function tickExposure(exposure, world) {
    settle(exposure, world);
    if (world.tick < exposure.from) {
        return;
    }
    for (let slot = 0; slot < world.alive.length; slot++) {
        if (world.alive[slot] === 1) {
            countBody(exposure, world, slot);
        }
    }
}

/**
 * Reads the reducer at the end of a run: an episode still running counts as `gained` if it has, else as `open`.
 * @param {Record<string, any>} exposure the reducer
 * @returns {{seed: number, from: number, valid: boolean, overflow: Record<string, any> | null, calls: {hunt: CallCounts, alarm: CallCounts}, episodes: EpisodeCounts, bodyTicks: number, effects: Record<string, {stackTicks: number, changedTicks: number}>}}
 *   the counts; `valid` is false once an episode was dropped
 * @throws {Error} when the episodes begun are not the sum of their ends
 */
export function readExposure(exposure) {
    const { seed, from, overflow, calls, bodyTicks, effects, rows } = exposure;
    const running = rows.filter((/** @type {any} */ row) => row.gained).length;
    const episodes = {
        ...exposure.episodes,
        gained: exposure.episodes.gained + running,
        open: rows.length - running,
    };
    const { gained, noGain, died, replaced, open, dropped, arrivals } = episodes;
    const ends = gained + noGain + died + replaced + open + dropped;
    if (ends !== arrivals) {
        throw new Error(
            `effect-exposure: ${arrivals} rally episodes began but ${ends} are accounted for (seed ${seed})`,
        );
    }
    return { seed, from, valid: overflow === null, overflow, calls, episodes, bodyTicks, effects };
}

/**
 * Attaches the reducer to a world: every visit of a live call to a body in range reaches it from then on.
 * @param {Record<string, any>} exposure the reducer
 * @param {Record<string, any>} world the world
 * @returns {void}
 */
export function attachExposure(exposure, world) {
    world.onHeard = (/** @type {number} */ hearer, /** @type {number} */ _loudness, /** @type {number} */ result) => {
        const [caller, half] = world.callScratch;
        const hunt = half === HUNT_FROM;
        const starts = (hunt ? world.huntTimer : world.alarmTimer)[caller] === world.lanes.callTicks[caller];
        noteHearing(exposure, { tick: world.tick, caller, hearer, kind: hunt ? 'hunt' : 'alarm', starts, result });
        if (hunt && result === HEARD.GAINED) {
            noteRallied(exposure, world, hearer);
        }
    };
}

/**
 * Reduces the step just run on an attached world: its calls and hunter deaths, then its episodes and bodies.
 * @param {Record<string, any>} exposure the reducer
 * @param {Record<string, any>} world the world after a step
 * @returns {void}
 */
export function stepExposure(exposure, world) {
    const { data } = world.events;
    const count = readEvents(world.events);
    for (let o = 0; o < count * EVENT_STRIDE; o += EVENT_STRIDE) {
        if (data[o] === EVENT_TYPE.PACK_CALLED) {
            noteCallMade(exposure, 'hunt', data[o + EVENT_TICK]);
        } else if (data[o] === EVENT_TYPE.ALARM_CALLED) {
            noteCallMade(exposure, 'alarm', data[o + EVENT_TICK]);
        } else if (data[o] === EVENT_TYPE.HUNTER_LEDGER) {
            const { GENOME_ID, BITE_GAIN_ENERGY, KILL_ENERGY } = EVENT.HUNTER_LEDGER;
            noteHunterDied(exposure, data[o + GENOME_ID], data[o + BITE_GAIN_ENERGY] + data[o + KILL_ENERGY]);
        }
    }
    tickExposure(exposure, world);
}

/**
 * @param {import('./role-budget-pack.js').PackBudget} pack a pack's budget (`budgetPack`)
 * @returns {{margin: number, energy: number}} the rallied hunter's catch margin less the lone one's in px, below 0 when the
 *   effects slow it (`packGain` takes the better hunter, so it reads 0 there), and the extra energy its chase spends
 */
export function signedPack(pack) {
    return { margin: pack.rallied.catchMargin - pack.lone.catchMargin, energy: pack.burn };
}

/**
 * Says where a rally fails first, so work goes there and not to its strength.
 * @param {{calls: {hunt: CallCounts}, effects: Record<string, {changedTicks: number}>}} read the counts (`readExposure`, or
 *   its sum over seeds)
 * @param {number} margin the signed pack margin (`signedPack`)
 * @returns {'call availability' | 'delivery' | 'role budget' | 'none'} no eligible hearer, eligible hearers without a raise, a
 *   rally that changes its hunter and gains it nothing, or none of them
 */
export function weakLink({ calls, effects }, margin) {
    if (calls.hunt.eligible === 0) {
        return 'call availability';
    }
    if (calls.hunt.applied === 0) {
        return 'delivery';
    }
    return effects.rallied.changedTicks > 0 && margin < 0 ? 'role budget' : 'none';
}
