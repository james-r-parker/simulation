// The effects a heard call raises (docs/designs/status-effects.md, "The social effects"): `hearOne` (js/sim/calls.js) calls
// `noteHeard` for each hearer that a call reaches. A hunt call a kin hunter hears at or above `hearThreshold` rallies it; an
// alarm that a caller with a threat on its rays gave alerts a non-hunter. A hearer gains a stack once per call, on the tick
// the call starts: `world.heardFrom` keeps, for each half, the last call the hearer noted (the caller's slot
// and genome id, and the tick the call began), and a call it already holds is not counted again. The row
// is hearing only: which caller a rally is credited to is `world.ralliedBy`, written by the raise that gains a stack
// (js/sim/effect-raise.js), so a call the cap refuses is heard but takes no credit. Allocates nothing, no RNG.

import { HEARD_FROM_STRIDE } from './agent-arrays.js';
import { EFFECT, raiseOn } from './effects.js';
import { callEffectsOn } from './effect-numbers.js';
import { isKin } from './kin.js';

/** Offset of the alarm half of a `heardFrom` row, the same as of a `heard` row. */
export const ALARM_FROM = 0;

/** Offset of the hunt half of a `heardFrom` row. */
export const HUNT_FROM = 3;

/**
 * What one hearing of a call came to, as `noteHeard` returns it for a diagnostic (js/evo/effect-exposure.js): `FAINT` under
 * `hearThreshold`; `OFF` a hunt call while the call effects have no strength; `UNFIT` a body the call raises nothing on (no
 * hunter or no kin, or for an alarm a hunter or an alarm with nothing in view); `LATE` a fit body after the call's first
 * tick; `REPEAT` the same call in another hash cell; `CAPPED` a raise the cap refused; `GAINED` a stack gained.
 */
export const HEARD = Object.freeze({ FAINT: 0, OFF: 1, UNFIT: 2, LATE: 3, REPEAT: 4, CAPPED: 5, GAINED: 6 });

/** What `noteCall` returns for a call that may raise its effect now; every other return is the `HEARD` reason it may not. */
const FRESH = -1;

/**
 * Notes a call as the last one the hearer heard, whether or not it can take a stack, on the tick the call starts only: a call is counted once, not
 * once a tick, however many live calls the hearer is in range of (`heardFrom` keeps just the last call, so comparing it
 * against a call that is still running would see a new one every tick), and once however many hash cells the hearer's body
 * covers (a repeat of the call this tick is not counted). A hearer that comes into range later hears the call
 * but gains no stack from it.
 * @param {any} world the world
 * @param {number} hearer the hearing slot
 * @param {number} caller the calling slot
 * @param {number} half `ALARM_FROM` or `HUNT_FROM`: the half of the row the call is heard in
 * @returns {number} `FRESH` when the call starts this tick and the hearer has not noted it, else `HEARD.LATE` or `HEARD.REPEAT`
 */
function noteCall(world, hearer, caller, half) {
    const timers = half === HUNT_FROM ? world.huntTimer : world.alarmTimer;
    if (timers[caller] !== world.lanes.callTicks[caller]) {
        return HEARD.LATE;
    }
    const row = hearer * HEARD_FROM_STRIDE + half;
    if (world.heardFrom[row + 2] === world.tick && world.heardFrom[row + 1] === world.genomeId[caller]) {
        return HEARD.REPEAT; // the hash lists a body in each cell its box covers, so the same call reaches it once per cell
    }
    world.heardFrom[row] = caller;
    world.heardFrom[row + 1] = world.genomeId[caller];
    world.heardFrom[row + 2] = world.tick;
    world.callHeard[caller * 2 + (half === HUNT_FROM ? 1 : 0)] = 1;
    return FRESH;
}

/**
 * A hunt call heard by a hunter that is kin of the caller gives it one `rallied` stack, once per call.
 * @param {any} world the world
 * @param {number} hearer the hearing slot
 * @param {number} caller the calling slot
 * @returns {number} what the hearing came to, a `HEARD` code
 */
function rally(world, hearer, caller) {
    if (world.huntBySpec[world.spec[hearer]] !== 1 || !isKin(world, hearer, caller)) {
        return HEARD.UNFIT;
    }
    const noted = noteCall(world, hearer, caller, HUNT_FROM);
    if (noted !== FRESH) {
        return noted;
    }
    return raiseOn(world, hearer, EFFECT.RALLIED, caller) ? HEARD.GAINED : HEARD.CAPPED;
}

/**
 * An alarm that a caller with a threat on its rays gave (`alarmSeen`) gives a non-hunter one `alert` stack, once per call.
 * An alarm with nothing in view gives none, so calling among kin for the boost does nothing.
 * @param {any} world the world
 * @param {number} hearer the hearing slot
 * @param {number} caller the calling slot
 * @returns {number} what the hearing came to, a `HEARD` code
 */
function alert(world, hearer, caller) {
    if (world.alarmSeen[caller] !== 1 || world.huntBySpec[world.spec[hearer]] === 1) {
        return HEARD.UNFIT;
    }
    const noted = noteCall(world, hearer, caller, ALARM_FROM);
    if (noted !== FRESH) {
        return noted;
    }
    return raiseOn(world, hearer, EFFECT.ALERT, caller) ? HEARD.GAINED : HEARD.CAPPED;
}

/**
 * Raises the effect a call gives one hearer. Called by `hearOne` for each caller and hearer in range; the call is the one in
 * `world.callScratch` (the caller's slot, then the half it is heard in).
 * @param {any} world the world
 * @param {number} hearer the hearing slot
 * @param {number} loudness the loudness the hearer hears the call at
 * @returns {number} what the hearing came to, a `HEARD` code
 */
export function noteHeard(world, hearer, loudness) {
    if (loudness < world.config.hearThreshold) {
        return HEARD.FAINT;
    }
    const { callScratch } = world;
    if (callScratch[1] !== HUNT_FROM) {
        return alert(world, hearer, callScratch[0]);
    }
    return callEffectsOn(world.config) ? rally(world, hearer, callScratch[0]) : HEARD.OFF;
}
