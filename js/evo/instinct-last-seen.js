// The last-seen instincts (senses-and-motor.md R6 and R7): one leaky hidden unit wired at birth to hold the side a body
// was last on and to wind down as the agent turns. A hunter's unit holds the prey side and steers toward it, so a hunter
// that loses prey off its rays turns after where it went (R6); a non-hunter's holds the threat side and steers away, so
// prey keep turning from a hunter that left view (R7). All of it is ordinary weights, inherited and mutated like the
// rest; no lane, no input.

import {
    BRAIN_IO,
    GENE_OUTPUTS,
    HIT_STRIDE,
    OUTPUT_INDEX,
    POOLED_CHANNELS,
    POOLED_STRIDE,
    POOLED_VALUES,
} from '../sim/brain-layout.js';
import { WEIGHT_CLAMP } from './mutation.js';

/** The unit's weight on its own last value: under 1, so the held side fades (a half-life of about 27 ticks at leak 0.51). */
export const LAST_SEEN_HOLD = 0.95;
/** The prey sine into the unit, per unit of strength: twice the turn weight, so one tick in view fills it. */
const SEEN_GAIN = 2;
/**
 * The agent's own turn rate into the unit, against the steer and not scaled: turning toward the held side (prey) or away
 * from it (threat) spends it at about the rate the bearing moves (a full-rate turn moves `maxTurn` radians a tick of a
 * held side worth about 0.6 radians). This is the prey unit's value; the threat unit's is its negative.
 */
export const TURN_SPEND = -0.3;
/** The way each unit steers: toward the held prey side, away from the held threat side. */
const STEER_SIGN = Object.freeze({ prey: 1, threat: -1 });

const clamp = (/** @type {number} */ v) => Math.max(-WEIGHT_CLAMP, Math.min(WEIGHT_CLAMP, v));

/**
 * @param {Readonly<Record<string, any>>} layout a `brainLayout(config)` result
 * @param {'prey' | 'threat'} [channel] the body class the unit holds (default `prey`)
 * @returns {{unit: number, seen: number, turnRate: number, hold: number, steer: number}} the weight-row indices the
 *   instinct writes: the last hidden unit's input weights from the channel's sine and the turn rate, its self weight,
 *   and its weight into `TURN`
 */
export function lastSeenCells(layout, channel = 'prey') {
    const unit = layout.hidden - 1;
    const sine = POOLED_CHANNELS.indexOf(channel) * POOLED_STRIDE + HIT_STRIDE - 1;
    const turnRate = POOLED_VALUES + BRAIN_IO.body.findIndex((input) => input.label === 'turn_rate');
    return {
        unit,
        seen: layout.wIn + sine * layout.hidden + unit,
        turnRate: layout.wIn + turnRate * layout.hidden + unit,
        hold: layout.wRec + unit * layout.hidden + unit,
        steer: layout.wOut + unit * layout.geneOutputs + GENE_OUTPUTS.indexOf(OUTPUT_INDEX.TURN),
    };
}

/**
 * Adds the last-seen terms to a row in place: the channel's sine into the last hidden unit at `SEEN_GAIN` x `amount`,
 * the turn rate at `TURN_SPEND` x the steer sign and the unit's self weight `LAST_SEEN_HOLD` (neither scaled, so a larger
 * `amount` steers harder without holding forever) and the unit into `TURN` at `amount` x the steer sign (toward prey,
 * away from a threat), each added and clamped. `amount` 0 changes nothing.
 * @param {Float32Array} row the weight row
 * @param {Readonly<Record<string, any>>} layout a `brainLayout(config)` result
 * @param {number} amount `instinctLastSeen` (a hunter) or `instinctLastSeenThreat` (a non-hunter) x `instinctWeight`
 * @param {'prey' | 'threat'} [channel] the body class the unit holds (default `prey`)
 * @returns {void}
 */
export function applyLastSeen(row, layout, amount, channel = 'prey') {
    if (amount === 0) {
        return;
    }
    const sign = STEER_SIGN[channel];
    const cells = lastSeenCells(layout, channel);
    row[cells.seen] = clamp(row[cells.seen] + SEEN_GAIN * amount);
    row[cells.turnRate] = clamp(row[cells.turnRate] + sign * TURN_SPEND);
    row[cells.hold] = clamp(row[cells.hold] + LAST_SEEN_HOLD);
    row[cells.steer] = clamp(row[cells.steer] + sign * amount);
}
