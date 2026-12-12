// The hunter energy budget's pure reducer (fair-chase.md, "Hunter survival before tuning", T7n): one life's opening energy, named
// intake and named spending, tick by tick, and the check that they add up to the energy it held. The budget is kept cumulative per tick
// of age, so a life can be cut at any age (a survivor is compared with a starved hunter at the age that one died). Conventions:
//   - an intake is the energy stored, never the energy offered: what a full store refused is counted in `capped` ticks, not credited;
//   - the closing energy of the tick a life ended on is what it held before its slot was freed; that remainder is the `reset`;
//   - what no flow explains stays a residual. It is never booked to a category, and over `RESIDUAL_LIMIT` a tick it throws.
// No world, no RNG: `scripts/lib/chase-losers-budget-world.mjs` feeds it from a running world, tests by hand.

/** Where a hunter's energy comes from after birth: stored kill, bite, meat and plant energy. */
export const INTAKE = Object.freeze(['kill', 'bite', 'carcass', 'plant']);
/**
 * Where it goes: metabolic (`standing`), movement (`move`, `sprint`), the three bite costs of E313 (`landed` kicks, `recoil`, `miss`), then
 * mating costs and gifts to children (`reproduction`), hunt calls and smoke, collisions and trampling (`impact`), toxin, disease, and
 * what other bodies took by biting or repelling it (`attacked`).
 */
export const SPEND = Object.freeze([
    'standing',
    'move',
    'sprint',
    'landed',
    'recoil',
    'miss',
    'reproduction',
    'calls',
    'impact',
    'sickness',
    'disease',
    'attacked',
]);
/** Every flow, in the order of a budget's rows: the intakes, then the spends. */
export const FLOWS = Object.freeze([...INTAKE, ...SPEND]);
/** The index of each flow in a row. @type {Readonly<Record<string, number>>} */
export const FLOW = Object.freeze(Object.fromEntries(FLOWS.map((name, i) => [name, i])));

/** The length of an age band in ticks; a life's last band may be shorter. */
export const BAND_TICKS = 250;
/** The most energy per tick a band may leave unexplained. */
export const RESIDUAL_LIMIT = 0.01;

const WIDTH = FLOWS.length;
const FIRST_ROWS = 256;

/**
 * @typedef {object} Budget one life's budget; row `a` of each array is the life at age `a`
 * @property {number} age the ticks noted
 * @property {Float64Array} energy the energy held at the end of each tick (row 0: the opening energy)
 * @property {Float64Array} flows each flow summed from birth, `FLOWS.length` values a row
 * @property {Uint32Array} capped the ticks so far whose intake filled the store
 * @property {number} reset the energy its slot still held when it was freed (0 for a life that has not ended)
 */

/** @typedef {{ticks: number, opening: number, closing: number, flows: Float64Array, capped: number}} Span a stretch of a life: its ticks, the energy at both ends and each flow over it */
/** @typedef {Span & {from: number, to: number, residual: number}} Band an age band: `residual` is the closing energy less what the flows explain */

/**
 * @param {number} opening the energy held at the end of the birth tick (age 0)
 * @returns {Budget} the budget of a life just begun
 */
export function createBudget(opening) {
    const energy = new Float64Array(FIRST_ROWS);
    energy[0] = opening;
    return {
        age: 0,
        energy,
        flows: new Float64Array(FIRST_ROWS * WIDTH),
        capped: new Uint32Array(FIRST_ROWS),
        reset: 0,
    };
}

/**
 * @template {Float64Array | Uint32Array} T
 * @param {T} array an array
 * @returns {T} a copy twice as long
 */
function doubled(array) {
    const next = new /** @type {any} */ (array.constructor)(array.length * 2);
    next.set(array);
    return next;
}

/**
 * Adds one tick of the life.
 * @param {Budget} budget the budget, updated in place
 * @param {{closing: number, flows: ArrayLike<number>, capped: boolean}} tick the energy held at its end, the tick's flows in `FLOWS` order
 *   (spends positive) and whether an intake filled the store
 * @returns {void}
 */
export function noteBudgetTick(budget, { closing, flows, capped }) {
    const age = budget.age + 1;
    if (age === budget.energy.length) {
        budget.energy = doubled(budget.energy);
        budget.flows = doubled(budget.flows);
        budget.capped = doubled(budget.capped);
    }
    budget.age = age;
    budget.energy[age] = closing;
    budget.capped[age] = budget.capped[age - 1] + (capped ? 1 : 0);
    for (let f = 0; f < WIDTH; f++) {
        budget.flows[age * WIDTH + f] = budget.flows[(age - 1) * WIDTH + f] + flows[f];
    }
}

/**
 * @param {Budget} budget a budget
 * @param {number} from the age the stretch starts at
 * @param {number} to the age it ends at, at most the ticks noted
 * @returns {Span} the stretch
 * @throws {Error} when the life does not cover it
 */
export function spanOf(budget, from, to) {
    if (!(from >= 0 && from <= to && to <= budget.age)) {
        throw new Error(`hunter-budget: no span ${from} to ${to} in a life of ${budget.age} ticks`);
    }
    return {
        ticks: to - from,
        opening: budget.energy[from],
        closing: budget.energy[to],
        flows: Float64Array.from(FLOWS, (_, f) => budget.flows[to * WIDTH + f] - budget.flows[from * WIDTH + f]),
        capped: budget.capped[to] - budget.capped[from],
    };
}

/**
 * @param {Span} span a stretch of a life
 * @returns {number} its closing energy less the opening energy, the intake credited and the spends debited: 0 when every change is named
 */
export function residualOf({ opening, closing, flows }) {
    let expected = opening;
    for (let f = 0; f < WIDTH; f++) {
        expected += f < INTAKE.length ? flows[f] : -flows[f];
    }
    return closing - expected;
}

/**
 * @param {Budget} budget a budget
 * @returns {Band[]} its completed `BAND_TICKS` bands, then the partial band it ended in (none when it ended on an edge)
 */
export function bandsOf(budget) {
    /** @type {Band[]} */
    const bands = [];
    for (let from = 0; from < budget.age; from += BAND_TICKS) {
        const to = Math.min(from + BAND_TICKS, budget.age);
        const span = spanOf(budget, from, to);
        bands.push({ ...span, from, to, residual: residualOf(span) });
    }
    return bands;
}

/**
 * Checks every band of a life against `RESIDUAL_LIMIT`.
 * @param {Budget} budget the budget
 * @param {{seed: number, born: number, genome: number}} life whose it is, for the message
 * @returns {Band[]} its bands
 * @throws {Error} naming the seed, tick, genome and band of the first residual over the limit
 */
export function reconcile(budget, { seed, born, genome }) {
    const bands = bandsOf(budget);
    for (const { ticks, residual, from, to, opening, closing } of bands) {
        if (!(Math.abs(residual) <= RESIDUAL_LIMIT * ticks)) {
            throw new Error(
                `hunter-budget: reconciliation failed: seed ${seed}, tick ${born + to}, genome ${genome}: age ${from} to ${to} leaves ${(residual / ticks).toFixed(4)} energy per tick unexplained (limit ${RESIDUAL_LIMIT}), opening ${opening.toFixed(3)}, closing ${closing.toFixed(3)}`,
            );
        }
    }
    return bands;
}

/** @typedef {'starved' | 'alive' | 'other' | 'censored'} Fate */
/** How a life counts; the primary contrast reads `starved` against `alive` only. @type {readonly Fate[]} */
export const FATES = Object.freeze(['starved', 'alive', 'other', 'censored']);

/**
 * @param {{age: number, limit: number, death: 'starved' | 'other' | null}} end the age the life was followed to, the age that counts as
 *   survival and how it died (null: it was alive when the run ended, or at `limit`)
 * @returns {Fate} `alive` at `limit` whatever followed, else how it died, else `censored`
 */
export function fateOf({ age, limit, death }) {
    if (age >= limit) {
        return 'alive';
    }
    return death ?? 'censored';
}
