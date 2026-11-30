// The hunter's last-seen-prey instinct (senses-and-motor.md R6): one leaky hidden unit wired at birth to hold the side the
// prey was last on, to wind down as the hunter turns that way, and to steer toward it, so a hunter that loses prey off its
// rays turns after where it went. All of it is ordinary weights, inherited and mutated like the rest; no lane, no input.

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
 * The hunter's own turn rate into the unit, negative and not scaled: turning toward the held side spends it at about the
 * rate the bearing closes (a full-rate turn closes `maxTurn` radians a tick of a held side worth about 0.6 radians).
 */
export const TURN_SPEND = -0.3;

const clamp = (/** @type {number} */ v) => Math.max(-WEIGHT_CLAMP, Math.min(WEIGHT_CLAMP, v));

/**
 * @param {Readonly<Record<string, any>>} layout a `brainLayout(config)` result
 * @returns {{unit: number, seen: number, turnRate: number, hold: number, steer: number}} the weight-row indices the
 *   instinct writes: the last hidden unit's input weights from the prey sine and the turn rate, its self weight, and its
 *   weight into `TURN`
 */
export function lastSeenCells(layout) {
    const unit = layout.hidden - 1;
    const sine = POOLED_CHANNELS.indexOf('prey') * POOLED_STRIDE + HIT_STRIDE - 1;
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
 * Adds the last-seen terms to a hunter's row in place: the prey sine into the last hidden unit at `SEEN_GAIN` x `amount`,
 * the turn rate at `TURN_SPEND` and the unit's self weight `LAST_SEEN_HOLD` (neither scaled, so a larger `amount` steers
 * harder without holding forever) and the unit into `TURN` at `amount`, each added and clamped. `amount` 0 changes
 * nothing.
 * @param {Float32Array} row the weight row
 * @param {Readonly<Record<string, any>>} layout a `brainLayout(config)` result
 * @param {number} amount `instinctLastSeen` x `instinctWeight`
 * @returns {void}
 */
export function applyLastSeen(row, layout, amount) {
    if (amount === 0) {
        return;
    }
    const cells = lastSeenCells(layout);
    row[cells.seen] = clamp(row[cells.seen] + SEEN_GAIN * amount);
    row[cells.turnRate] = clamp(row[cells.turnRate] + TURN_SPEND);
    row[cells.hold] = clamp(row[cells.hold] + LAST_SEEN_HOLD);
    row[cells.steer] = clamp(row[cells.steer] + amount);
}
