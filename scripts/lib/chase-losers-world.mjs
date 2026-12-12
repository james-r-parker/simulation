// Feeds `chase-losers.mjs` from a running world (same headless, deterministic run as `starved-hunters-world.mjs`). Each live hunter
// slot keeps the chases it resolves that opened at or after burn-in and before `juvenileTicks` of age. A life settles into a group
// when it starves (at or after burn-in: `starved`) or first reaches `juvenileTicks` of age alive (`lived`, and it stays lived whatever
// follows); a life that ends any other way before either is discarded. A chase that resolves after its hunter is lived (it was still
// open at `juvenileTicks`) is folded straight into `lived` as it resolves. Age is `world.ageTicks[slot]`, read at the tick's end, so a
// chase's age at its opening is `ageTicks - (tick - openedTick)`.

import { chanceFlag } from './chase-opening-world.mjs';
import { createOpeningRings, FLAG, recordOpeningTick, resetOpeningSlot } from './chase-opening.mjs';
import { BURN_IN_TICKS } from '../../js/sim/burn-in.js';
import { DEATH_CAUSE } from '../../js/sim/events.js';
import { addChase, createExposure, createGroup, foldChases, foldExposure } from './chase-losers.mjs';
import {
    clearLedgerSlot,
    createLedgerFeed,
    noteLedgerBirth,
    readLedgerHunter,
    settleLedger,
} from './energy-ledger-world.mjs';
import {
    clearKickSlot,
    collectBites,
    createKickFeed,
    noteKickBirth,
    readKickHunter,
    settleKicks,
    snapshotKickFeed,
} from './bite-kicks-world.mjs';
import {
    clearBiteCostSlot,
    createBiteCostFeed,
    readBiteCostHunter,
    settleBiteCost,
    snapshotBiteCostFeed,
} from './bite-cost-world.mjs';
import {
    budgetBrain,
    budgetPhases,
    createBudgetFeed,
    finishBudgets,
    readBudgetTick,
} from './chase-losers-budget-world.mjs';
import { championStrikes, createJawFeed, readJawHunter } from './chase-losers-empty-jaw-world.mjs';
import { contrastOf } from './chase-losers-match.mjs';
import { runHooked } from './chase-losers-run.mjs';
import { afterStart, observeScan, forEachLifeEvent, hookChases } from './starved-hunters-world.mjs';

const IDLE = 0;

/**
 * @param {Readonly<Record<string, any>>} config the world's config
 * @param {number} burnIn the first tick read
 * @returns {Record<string, any>} a collector: the two groups, the exposures, the lives counted and the per-slot state
 */
export function createLosersCollector(config, burnIn) {
    return {
        burnIn,
        juvenileTicks: config.juvenileTicks,
        starved: createGroup(),
        lived: createGroup(),
        worldExposure: createExposure(),
        starvedExposure: createExposure(),
        lives: { starved: 0, lived: 0 },
        ledger: createLedgerFeed(config, burnIn),
        kicks: createKickFeed(config, burnIn),
        biteCost: createBiteCostFeed(config),
        jaw: createJawFeed(),
        rings: createOpeningRings(config.maxAgents),
        before: new Uint8Array(config.maxAgents),
        isLived: new Uint8Array(config.maxAgents),
        chases: Array.from({ length: config.maxAgents }, () => []),
        handleEvents,
        readHunter,
        clearSlot,
    };
}

/**
 * Notes a resolved chase of a hunter (the chase record of `scene-approach.js`): kept for the life, or folded at once when the
 * hunter already lived. Chases opened before burn-in or from `juvenileTicks` of age are not read.
 * @param {Record<string, any>} c the collector
 * @param {Record<string, any>} world the world
 * @param {{slot: number, outcome: number, openedTick: number}} chase the record
 * @returns {void}
 */
export function noteLoserChase(c, world, { slot, outcome, openedTick }) {
    const age = world.ageTicks[slot] - (world.tick - openedTick);
    if (openedTick < c.burnIn || age >= c.juvenileTicks) {
        return;
    }
    const record = { age, outcome, ticks: world.tick - openedTick };
    if (c.isLived[slot] === 1) {
        addChase(c.lived, record);
    } else {
        c.chases[slot].push(record);
    }
}

/**
 * @param {Record<string, any>} c the collector
 * @param {number} slot a slot whose life ended or began
 * @returns {void}
 */
function clearSlot(c, slot) {
    resetOpeningSlot(c.rings, slot);
    c.chases[slot].length = 0;
    c.isLived[slot] = 0;
    c.before[slot] = IDLE;
    clearLedgerSlot(c.ledger, slot);
    clearKickSlot(c.kicks, slot);
    clearBiteCostSlot(c.biteCost, slot);
}

/**
 * Settles a life's bite-cost split into a group, when the ledger read the life (call before `settleLedger`).
 * @param {Record<string, any>} c the collector
 * @param {number} slot the settled life's slot
 * @param {'starved' | 'lived'} group where it goes
 * @returns {void}
 */
function settleBite(c, slot, group) {
    if (c.ledger.read[slot] === 1) {
        settleBiteCost(c.biteCost, slot, group);
    }
}

/**
 * Settles starved lives (from the rings up to the tick before) and clears dead and born slots.
 * @param {Record<string, any>} c the collector
 * @param {Record<string, any>} world the world
 * @returns {void}
 */
function handleEvents(c, world) {
    forEachLifeEvent(
        world,
        (slot, hunter, cause) => {
            if (hunter && cause === DEATH_CAUSE.STARVED && c.isLived[slot] === 0 && world.tick >= c.burnIn) {
                foldChases(c.starved, c.chases[slot]);
                foldExposure(c.rings, slot, c.starvedExposure);
                c.lives.starved += 1;
                settleBite(c, slot, 'starved');
                settleLedger(c.ledger, slot, 'starved');
                settleKicks(c.kicks, slot, 'starved');
            }
            clearSlot(c, slot);
        },
        (slot) => {
            clearSlot(c, slot);
            noteLedgerBirth(c.ledger, world, slot);
            noteKickBirth(c.kicks, world, slot);
        },
    );
}

/**
 * Reads one live hunter's tick: its exposure, and its settling into `lived` the first tick it is old enough.
 * @param {Record<string, any>} c the collector
 * @param {Record<string, any>} world the world
 * @param {{phase: Uint8Array, openedTick: Float64Array}} approach the approach scene
 * @param {number} slot a live hunter's slot
 * @returns {void}
 */
function readHunter(c, world, approach, slot) {
    const flag = chanceFlag(world, approach, slot, c.before[slot]);
    c.worldExposure.hunterTicks += 1;
    c.worldExposure.sightTicks += flag === FLAG.NONE ? 0 : 1;
    recordOpeningTick(c.rings, slot, 0, flag);
    readLedgerHunter(c.ledger, world, slot);
    readKickHunter(c.kicks, world, slot);
    if (c.ledger.read[slot] === 1) {
        readBiteCostHunter(c.biteCost, world, { slot, landed: c.kicks.count[slot] > 0 });
    }
    readJawHunter(c.jaw, world, { slot, landed: c.kicks.count[slot], recoilBefore: c.biteCost.recoilSnap[slot] });
    if (c.isLived[slot] === 0 && world.ageTicks[slot] >= c.juvenileTicks) {
        c.isLived[slot] = 1;
        foldChases(c.lived, c.chases[slot]);
        c.chases[slot].length = 0;
        c.lives.lived += 1;
        settleBite(c, slot, 'lived');
        settleLedger(c.ledger, slot, 'lived');
        settleKicks(c.kicks, slot, 'lived');
    }
}

/**
 * Reads the tick just stepped: finds its bites, then settles lives and reads every hunter.
 * @param {Record<string, any>} c the collector
 * @param {Record<string, any>} world the world, after the step and the observer's feed
 * @param {{phase: Uint8Array, openedTick: Float64Array}} approach the observer's approach scene
 * @returns {void}
 */
export function observeLosersTick(c, world, approach) {
    collectBites(c.kicks, world);
    observeScan(c, world, approach);
}

/** @param {Record<string, any>} c the collector @param {Record<string, any>} w the world, after the physics phase @returns {void} */
function snapshotAll(c, w) {
    snapshotKickFeed(c.kicks, w);
    snapshotBiteCostFeed(c.biteCost, w);
}

/**
 * Runs one seed headless and returns the groups, the exposures, the lives counted and the energy-ledger reading (`ledger`) the bite-kick reading (`kicks`), the bite-cost split (`biteCost`), the empty-jaw reading (`jaw`) and the matched budget contrast (`contrast`).
 * @param {{seed: number, ticks: number, configOverrides?: Record<string, any>, policy?: string, burnIn?: number}} options the run
 * @returns {{starved: import('./chase-losers.mjs').Group, lived: import('./chase-losers.mjs').Group,
 *   worldExposure: import('./chase-losers.mjs').Exposure, starvedExposure: import('./chase-losers.mjs').Exposure,
 *   lives: {starved: number, lived: number}, ledger: import('./energy-ledger.mjs').LedgerReading,
 *   kicks: import('./bite-kicks.mjs').KickReading, biteCost: import('./bite-cost.mjs').BiteReading,
 *   jaw: import('./chase-losers-empty-jaw.mjs').JawSeed, contrast: import('./chase-losers-match.mjs').SeedContrast}} the reading
 * @throws {Error} when a hunter's energy budget does not reconcile, naming the seed, tick and genome
 */
export function collectLosers({ burnIn = BURN_IN_TICKS, ...run }) {
    /** @type {Record<string, any>} */
    let c = {};
    /** @type {Record<string, any>} */
    let budget = {};
    const { world, policy } = runHooked(run, (config, observer) => {
        c = createLosersCollector(config, burnIn);
        hookChases(observer, c, noteLoserChase);
        budget = createBudgetFeed(config, burnIn);
        return {
            onTick: afterStart(c.before, observer, (w, approach) => {
                observeLosersTick(c, w, approach);
                readBudgetTick(budget, w);
            }),
            afterPhysics: (w) => snapshotAll(c, w),
            wrapPhases: (phases) => budgetPhases(budget, phases),
            wrapBrain: (brain) => budgetBrain(budget, brain),
        };
    });
    const { starved, lived, worldExposure, starvedExposure, lives } = c;
    return {
        starved,
        lived,
        worldExposure,
        starvedExposure,
        lives,
        ledger: { starved: c.ledger.starved, lived: c.ledger.lived },
        biteCost: { starved: c.biteCost.starved, lived: c.biteCost.lived },
        kicks: { starved: c.kicks.starved, lived: c.kicks.lived, check: c.kicks.check },
        jaw: {
            lives: [...c.jaw.values()],
            endTick: world.tick,
            juvenileTicks: c.juvenileTicks,
            burnIn,
            strikes: championStrikes({ policy, configOverrides: run.configOverrides }),
        },
        contrast: contrastOf(finishBudgets(budget)),
    };
}
