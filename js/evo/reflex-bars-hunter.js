// The bars the hunter's and the defender's rows give (brain-reflex-tests.md, T22b): the predator's turn and thrust from the
// row `predator:forager`, the defender's turn from `defender:predator`. A row that is impossible, or whose step the job does
// not read, gives none and the caller keeps the hand-set number labelled with the row's status; a row that is `ok` or `tight`
// gives its bar from the step's slack, as `turnShare` does for a flight (docs/designs/role-budget.md, "The matrix"). Pure.

import { gapAtAwareness, playFrame, bestEffort } from './role-budget-chase.js';
import { roleParams } from './role-budget-params.js';
import { FORAGER_TURN } from './role-budget-warn.js';
import { swingTicks } from './role-budget-kinematics.js';
import { HAND_SET } from './reflex-bars-hand.js';
import { turnShare } from './reflex-bars-derived.js';
import { source } from './reflex-bars-source.js';

/**
 * @param {import('./role-budget-cell.js').Cell | undefined} step a row's cell
 * @returns {step is import('./role-budget-cell.js').Cell & {margin: number}} whether it has slack to read
 */
const readable = (step) =>
    step !== undefined && step.status !== 'impossible' && step.status !== 'n/a' && step.margin !== null;

/**
 * @param {string} bar the bar's path
 * @param {number} value its value
 * @param {import('./role-budget-matrix.js').Row} row the row it reads
 * @param {string} note why the bar has this value
 * @returns {import('./reflex-bars-source.js').BarSource} a record of a bar derived from the row
 */
const fromRow = (bar, value, row, note) =>
    source(bar, value, { source: 'budget', row: row.name, rowStatus: row.status, note });

/**
 * @param {string} bar the bar's path
 * @param {number} value its hand-set value
 * @param {import('./role-budget-matrix.js').Row} row the row it would read
 * @param {string} step the step it would read
 * @returns {import('./reflex-bars-source.js').BarSource} a record of a hand-set bar and why no row gave it
 */
const byHand = (bar, value, row, step) =>
    source(bar, value, {
        row: row.name,
        rowStatus: row.status,
        note: `the row's ${step} step is ${row.cells[step]?.status ?? 'not built'} at this config: no bar is derived from it; hand-set, the reference's result is reported`,
    });

/**
 * The share of the `TURN` range a body needs for the quarter turn of a flight (`FORAGER_TURN`, the row's own swing) inside
 * the turn step's slack.
 * @param {Readonly<Record<string, any>>} config the validated config
 * @param {string} spec the turning body
 * @param {number} margin the step's slack in ticks
 * @returns {number} the share
 */
function quarterTurn(config, spec, margin) {
    const { start, inertia } = roleParams(config, spec).turnRate;
    return turnShare(swingTicks(FORAGER_TURN, start, inertia), margin);
}

/**
 * @param {Readonly<Record<string, any>>} config the validated config
 * @param {import('./role-budget-model.js').RoleModel} model the model options
 * @returns {number} the ticks the perfect chase of the predator against the forager takes to the kill (a run step with slack
 *   is read only from a chase that kills, so the tick is there)
 */
function killTicks(config, model) {
    const [hunter, prey] = [roleParams(config, 'predator'), roleParams(config, 'forager')];
    const aware = gapAtAwareness(hunter, prey);
    const { effort } = bestEffort(hunter, prey, { model }, aware);
    return /** @type {number} */ (playFrame(hunter, prey, aware, { model, effort }).killTick);
}

/**
 * The hunter's bars from its row against the forager. `turn` is the quarter turn at the predator's turn rate inside the
 * `turn` step's slack. `thrust` is the time-dilation bound of the `run` step: the perfect chase takes `T` ticks to the kill and
 * the step leaves `m` more, so a hunter running at the share `T / (T + m)` of its thrust still kills in time.
 * @param {Readonly<Record<string, any>>} config the validated config
 * @param {import('./role-budget-model.js').RoleModel} model the model options
 * @param {import('./role-budget-matrix.js').Row} row the built row `predator:forager`
 * @returns {{turn: number, thrust: number, sources: import('./reflex-bars-source.js').BarSource[]}} the shares (hand-set
 *   where the row gave none) and one record each
 */
export function predatorBars(config, model, row) {
    const { turn: turnStep, run: runStep } = row.cells;
    /** @type {number} */
    let turn = HAND_SET.predator.turn;
    /** @type {number} */
    let thrust = HAND_SET.predator.thrust;
    const sources = [];
    if (readable(turnStep)) {
        turn = quarterTurn(config, 'predator', turnStep.margin);
        const note = `turn step: a quarter turn at the predator's turn rate with ${turnStep.margin} ticks of slack`;
        sources.push(fromRow('predator.turn', turn, row, note));
    } else {
        sources.push(byHand('predator.turn', turn, row, 'turn'));
    }
    if (readable(runStep)) {
        const kill = killTicks(config, model);
        thrust = kill / (kill + runStep.margin);
        const note = `run step: the kill takes ${kill} ticks and the step leaves ${runStep.margin}, so the least share of the thrust is the first over the sum`;
        sources.push(fromRow('predator.thrust', thrust, row, note));
    } else {
        sources.push(byHand('predator.thrust', thrust, row, 'run'));
    }
    return { turn, thrust, sources };
}

/**
 * The defender's turn to a heard call, from its row against the hunter: the quarter turn at the defender's turn rate inside
 * the `turn` step's slack. The step is read only when the defence is possible, which is not so at the defaults.
 * @param {Readonly<Record<string, any>>} config the validated config
 * @param {import('./role-budget-matrix.js').Row} row the built row `defender:predator`
 * @returns {{turn: number, source: import('./reflex-bars-source.js').BarSource}} the share and its record
 */
export function defenderTurnBar(config, row) {
    const step = row.cells.turn;
    if (!readable(step)) {
        return { turn: HAND_SET.role.turn, source: byHand('role.turn', HAND_SET.role.turn, row, 'turn') };
    }
    const turn = quarterTurn(config, 'defender', step.margin);
    const note = `turn step: a quarter turn at the defender's turn rate with ${step.margin} ticks of slack`;
    return { turn, source: fromRow('role.turn', turn, row, note) };
}
