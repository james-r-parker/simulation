// Feeds `js/evo/hunter-budget.js` from a running world, inside the chase-losers pass: every hunter born at or after burn-in, from its birth to
// its death, to `juvenileTicks` of age or to the end of the run. Nothing in `js/sim` is changed. A change of energy is read at the
// update that made it: the lifecycle phase is stepped here one part at a time, in the order of `js/sim/step.js` (a test holds a world
// stepped so to the hash of one stepped plainly), and the policy's `childBrain` and `onDeath` are wrapped to read a mother's energy before her
// gift and a body's energy before its slot is freed.
//
// What books a flow, so that the sum is a check and not a tautology:
//   - the sim's own counters: kill, bite and meat energy stored, the standing, move and sprint costs, the recoils and the bite cost;
//   - E313's split of that bite cost: the recoil first, then the rest is a strike miss when BITE was held with nothing in the jaws and a
//     landed kick otherwise;
//   - the gift a birth takes, from `giftOf` at the birth;
//   - the loss over a part that has one cause: calls (signal), mating costs (mate), toxin, disease, and `impact` (physics) when the last
//     loss was a collision or a trampling;
//   - what a feed leaves short of those counters is `attacked` only when the hunter was bitten or shoved by a defender that tick.
// Anything else stays unexplained, and `reconcile` throws on it.

import { createBudget, fateOf, FLOW, FLOWS, noteBudgetTick, reconcile } from '../../js/evo/hunter-budget.js';
import { SOURCE_NAMES } from '../../js/evo/blind-bite-tracker.js';
import { OUTPUT_COUNT, OUTPUT_INDEX } from '../../js/sim/brain-layout.js';
import { stepDisease } from '../../js/sim/disease.js';
import { applyCosts, LOSS_CAUSE } from '../../js/sim/energy.js';
import { DEATH_CAUSE, EVENT, EVENT_STRIDE, EVENT_TYPE, readEvents } from '../../js/sim/events.js';
import { feed as feedPhase } from '../../js/sim/feeding.js';
import { tallyReady } from '../../js/sim/merit-tally.js';
import { agePollen } from '../../js/sim/pollination.js';
import { fillFloor, reap } from '../../js/sim/population.js';
import { advancePregnancies, giftOf, mate, splitAll } from '../../js/sim/reproduction.js';
import { STEP_PHASES } from '../../js/sim/step.js';
import { stepToxin } from '../../js/sim/toxin.js';

const WIDTH = FLOWS.length;
/** A difference of two stored energies under this is rounding. */
const EPSILON = 1e-9;

/** The cumulative counters a feed or a cost phase moves, each with the flow it books (the bite cost and the food are split by hand). */
const FEED_COUNTERS = Object.freeze({
    ledgerKillEnergy: FLOW.kill,
    ledgerBiteGain: FLOW.bite,
    ledgerCarcass: FLOW.carcass,
});
const COST_COUNTERS = Object.freeze({
    ledgerStanding: FLOW.standing,
    ledgerMove: FLOW.move,
    ledgerSprint: FLOW.sprint,
});
const MARKED = Object.freeze([
    ...Object.keys(FEED_COUNTERS),
    ...Object.keys(COST_COUNTERS),
    'foodEnergy',
    'ledgerBiteCost',
    'recoilEnergyLife',
]);

/**
 * @typedef {object} BudgetLife one settled life, keyed by seed, birth tick and genome id
 * @property {number} born the birth tick
 * @property {number} id the genome id
 * @property {string} source the birth source (`SOURCE_NAMES`)
 * @property {number | null} mother the mother's energy just before her gift, null for a hunter with no mother
 * @property {number} initial the energy it began with
 * @property {import('../../js/evo/hunter-budget.js').Fate} fate how it counts
 * @property {string | null} cause its `DEATH_CAUSE` name, null while alive
 * @property {import('../../js/evo/hunter-budget.js').Budget} budget its budget, to its last tick or to the age limit
 * @property {import('../../js/evo/hunter-budget.js').Band[]} bands its reconciled age bands
 */

/**
 * @param {Readonly<Record<string, any>>} config the world's config
 * @param {number} burnIn the first birth tick read
 * @returns {Record<string, any>} the feed: the settled `lives` and the per-slot state of those being followed
 */
export function createBudgetFeed(config, burnIn) {
    const slots = config.maxAgents;
    return {
        seed: config.seed,
        burnIn,
        limit: config.juvenileTicks,
        lives: /** @type {BudgetLife[]} */ ([]),
        open: /** @type {(Record<string, any> | null)[]} */ (new Array(slots).fill(null)),
        motherEnergy: new Float64Array(slots).fill(NaN),
        energy: new Float64Array(slots),
        marks: Object.fromEntries(MARKED.map((name) => [name, new Float64Array(slots)])),
        tick: new Float64Array(slots * WIDTH),
        capped: new Uint8Array(slots),
        struck: new Uint8Array(slots),
    };
}

/**
 * @param {Record<string, any>} f the feed
 * @param {(slot: number) => void} visit what to do with each followed slot
 * @returns {void}
 */
function eachOpen(f, visit) {
    for (let slot = 0; slot < f.open.length; slot++) {
        if (f.open[slot] !== null) {
            visit(slot);
        }
    }
}

/**
 * Runs a part of the tick that can only take energy for one reason, and books what it took to a flow.
 * @param {Record<string, any>} f the feed
 * @param {Record<string, any>} world the world
 * @param {{run: () => void, flow: number, when?: (slot: number) => boolean}} part the part, its flow, and the evidence a slot needs for the loss to be booked
 * @returns {void}
 */
function bookLoss(f, world, { run, flow, when = () => true }) {
    f.energy.set(world.energy);
    run();
    eachOpen(f, (slot) => {
        const loss = f.energy[slot] - world.energy[slot];
        if (loss !== 0 && when(slot)) {
            f.tick[slot * WIDTH + flow] += loss;
        }
    });
}

/** @param {Record<string, any>} f the feed @param {Record<string, any>} world the world; marks the cumulative counters @returns {void} */
function markCounters(f, world) {
    for (const name of MARKED) {
        f.marks[name].set(world[name]);
    }
}

/**
 * @param {Record<string, any>} f the feed
 * @param {Record<string, any>} world the world
 * @param {string} name a marked counter
 * @param {number} slot a slot
 * @returns {number} what the counter gained since the mark
 */
const gained = (f, world, name, slot) => world[name][slot] - f.marks[name][slot];

/**
 * Splits a feed's bite cost as E313 does: the recoil, then a strike miss or a landed kick.
 * @param {Record<string, any>} f the feed
 * @param {Record<string, any>} world the world, after the feed and before its tick counter moves
 * @param {number} slot a followed slot
 * @returns {number} the whole bite cost
 */
function bookBiteCost(f, world, slot) {
    const total = gained(f, world, 'ledgerBiteCost', slot);
    const recoil = gained(f, world, 'recoilEnergyLife', slot);
    // `noteJaws` stamps the tick being stepped as `world.tick + 1`; only a hunter holding BITE with no stamp is charged a miss.
    const missed =
        world.outputs[slot * OUTPUT_COUNT + OUTPUT_INDEX.BITE] > 0 && world.jawsStamp[slot] !== world.tick + 1;
    const at = slot * WIDTH;
    f.tick[at + FLOW.recoil] += recoil;
    f.tick[at + (missed ? FLOW.miss : FLOW.landed)] += total - recoil;
    return total;
}

/**
 * Finds the hunters that another body took energy from in the feed just run: bitten, or shoved by a defender.
 * @param {Record<string, any>} f the feed
 * @param {Record<string, any>} world the world
 * @returns {void}
 */
function markStruck(f, world) {
    for (let slot = 0; slot < f.struck.length; slot++) {
        f.struck[slot] = world.lastBiter[slot] !== 0 && world.lastBiteTick[slot] === world.tick ? 1 : 0;
    }
    const d = world.events.data;
    for (let i = 0; i < readEvents(world.events); i++) {
        const o = i * EVENT_STRIDE;
        if (d[o] === EVENT_TYPE.DEFENDER_SHOVED) {
            f.struck[d[o + EVENT.DEFENDER_SHOVED.TARGET]] = 1;
        }
    }
}

/**
 * Runs the feed phase and books its intake, its bite cost and what other bodies took.
 * @param {Record<string, any>} f the feed
 * @param {Record<string, any>} world the world
 * @returns {void}
 */
function bookFeed(f, world) {
    f.energy.set(world.energy);
    markCounters(f, world);
    feedPhase(/** @type {any} */ (world), world.hash);
    markStruck(f, world);
    eachOpen(f, (slot) => {
        const at = slot * WIDTH;
        const food = gained(f, world, 'foodEnergy', slot);
        let intake = food;
        for (const [name, flow] of Object.entries(FEED_COUNTERS)) {
            const stored = gained(f, world, name, slot);
            f.tick[at + flow] += stored;
            intake += name === 'ledgerCarcass' ? 0 : stored;
        }
        f.tick[at + FLOW.plant] += food - gained(f, world, 'ledgerCarcass', slot);
        const cost = bookBiteCost(f, world, slot);
        const full = f.energy[slot] + intake >= world.lanes.maxEnergy[slot] - EPSILON;
        f.capped[slot] = intake > 0 && full ? 1 : 0;
        const taken = f.energy[slot] + intake - cost - world.energy[slot];
        if (f.struck[slot] === 1 && taken > EPSILON) {
            f.tick[at + FLOW.attacked] += taken;
        }
    });
}

/**
 * The lifecycle phase of `js/sim/step.js`, in its order, with each part's flows booked.
 * @param {Record<string, any>} f the feed
 * @param {any} world the world
 * @param {any} policy the wrapped brain policy
 * @returns {void}
 */
function lifecycle(f, world, policy) {
    agePollen(world);
    bookLoss(f, world, { run: () => stepToxin(world), flow: FLOW.sickness });
    bookLoss(f, world, { run: () => stepDisease(world), flow: FLOW.disease });
    bookFeed(f, world);
    bookLoss(f, world, { run: () => mate(world, policy), flow: FLOW.reproduction });
    markCounters(f, world);
    applyCosts(world);
    eachOpen(f, (slot) => {
        for (const [name, flow] of Object.entries(COST_COUNTERS)) {
            f.tick[slot * WIDTH + flow] += gained(f, world, name, slot);
        }
    });
    advancePregnancies(world, policy);
    tallyReady(world);
    splitAll(world, policy);
    reap(world, policy);
    fillFloor(world, policy);
}

/**
 * @param {Record<string, any>} f the feed
 * @param {Readonly<Record<string, (world: any, policy: any) => void>>} phases the phase overrides to add to
 * @returns {Readonly<Record<string, (world: any, policy: any) => void>>} the overrides, booking the signal, physics and lifecycle phases
 */
export function budgetPhases(f, phases) {
    const own = Object.fromEntries(STEP_PHASES.map(({ name, run }) => [name, run]));
    const { signal, physics } = { ...own, ...phases };
    return Object.freeze({
        ...phases,
        signal(world, policy) {
            bookLoss(f, world, { run: () => signal(world, policy), flow: FLOW.calls });
        },
        physics(world, policy) {
            const hit = (/** @type {number} */ slot) =>
                world.lastLoss[slot] === LOSS_CAUSE.COLLISION || world.lastLoss[slot] === LOSS_CAUSE.TRAMPLE;
            bookLoss(f, world, { run: () => physics(world, policy), flow: FLOW.impact, when: hit });
        },
        lifecycle: (world, policy) => lifecycle(f, world, policy),
    });
}

/**
 * @param {Record<string, any>} f the feed
 * @param {Record<string, any>} brain the policy's brain hooks
 * @returns {Record<string, any>} the same hooks, with `childBrain` noting the mother's energy and gift and `onDeath` closing a followed life first
 */
export function budgetBrain(f, brain) {
    return Object.assign(Object.create(brain), {
        childBrain(
            /** @type {any} */ world,
            /** @type {number} */ child,
            /** @type {number} */ mother,
            /** @type {any[]} */ ...rest
        ) {
            f.motherEnergy[child] = world.energy[mother];
            if (f.open[mother] !== null) {
                f.tick[mother * WIDTH + FLOW.reproduction] += giftOf(world, mother);
            }
            return brain.childBrain(world, child, mother, ...rest);
        },
        onDeath(/** @type {any} */ world, /** @type {number} */ slot, /** @type {number} */ cause) {
            if (f.open[slot] !== null) {
                closeTick(f, world, slot);
                f.open[slot].budget.reset = world.energy[slot];
                settle(f, slot, cause);
            }
            brain.onDeath?.(world, slot, cause);
        },
    });
}

/**
 * Adds the tick's flows to a followed life and clears them.
 * @param {Record<string, any>} f the feed
 * @param {Record<string, any>} world the world
 * @param {number} slot a followed slot
 * @returns {void}
 */
function closeTick(f, world, slot) {
    const at = slot * WIDTH;
    noteBudgetTick(f.open[slot].budget, {
        closing: world.energy[slot],
        flows: f.tick.subarray(at, at + WIDTH),
        capped: f.capped[slot] === 1,
    });
    f.tick.fill(0, at, at + WIDTH);
    f.capped[slot] = 0;
}

const CAUSE_NAMES = Object.fromEntries(Object.entries(DEATH_CAUSE).map(([name, code]) => [code, name.toLowerCase()]));

/**
 * Reconciles a followed life and keeps it.
 * @param {Record<string, any>} f the feed
 * @param {number} slot its slot
 * @param {number} [cause] the `DEATH_CAUSE` it died of; none when it is alive
 * @returns {void}
 */
function settle(f, slot, cause) {
    const life = f.open[slot];
    f.open[slot] = null;
    const death = cause === undefined ? null : cause === DEATH_CAUSE.STARVED ? 'starved' : 'other';
    f.lives.push({
        ...life,
        fate: fateOf({ age: life.budget.age, limit: f.limit, death }),
        cause: cause === undefined ? null : CAUSE_NAMES[cause],
        bands: reconcile(life.budget, { seed: f.seed, born: life.born, genome: life.id }),
    });
}

/**
 * Opens the life of a hunter born this tick; its energy is read after the gift, before it has paid anything.
 * @param {Record<string, any>} f the feed
 * @param {Record<string, any>} world the world, after the step
 * @param {number} slot the born slot
 * @returns {void}
 */
function openLife(f, world, slot) {
    const mother = world.parentA[slot] === 0 ? NaN : f.motherEnergy[slot];
    f.motherEnergy[slot] = NaN;
    f.tick.fill(0, slot * WIDTH, (slot + 1) * WIDTH);
    f.capped[slot] = 0;
    if (world.tick < f.burnIn || world.alive[slot] !== 1 || world.huntBySpec[world.spec[slot]] !== 1) {
        return;
    }
    f.open[slot] = {
        born: world.tick,
        id: world.genomeId[slot],
        source: SOURCE_NAMES[world.birthSource[slot]],
        mother: Number.isNaN(mother) ? null : mother,
        initial: world.energy[slot],
        budget: createBudget(world.energy[slot]),
    };
}

/**
 * Reads the tick just stepped: closes it for every followed hunter still alive, settles those that reached the age limit, then opens the tick's births.
 * @param {Record<string, any>} f the feed
 * @param {Record<string, any>} world the world, after the step
 * @returns {void}
 */
export function readBudgetTick(f, world) {
    eachOpen(f, (slot) => {
        closeTick(f, world, slot);
        if (f.open[slot].budget.age >= f.limit) {
            settle(f, slot);
        }
    });
    const d = world.events.data;
    for (let i = 0; i < readEvents(world.events); i++) {
        const o = i * EVENT_STRIDE;
        if (d[o] === EVENT_TYPE.AGENT_BORN) {
            openLife(f, world, d[o + EVENT.AGENT_BORN.SLOT]);
        }
    }
}

/**
 * Settles the lives the run ended on: none has reached the age limit, so each is censored.
 * @param {Record<string, any>} f the feed
 * @returns {BudgetLife[]} every life read, in the order they settled
 */
export function finishBudgets(f) {
    eachOpen(f, (slot) => settle(f, slot));
    return f.lives;
}
