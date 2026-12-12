// The budget feed on a quarter of the world, small enough for the fast tier; the whole world is in `chase-losers-budget.slow.test.js`.
import { describe, expect, it } from 'vitest';
import { FLOW, FLOWS } from '../js/evo/hunter-budget.js';
import { SOURCE_NAMES } from '../js/evo/blind-bite-tracker.js';
import { createEventRing, EVENT, EVENT_TYPE, pushEvent } from '../js/sim/events.js';
import {
    budgetBrain,
    budgetPhases,
    createBudgetFeed,
    finishBudgets,
    readBudgetTick,
} from '../scripts/lib/chase-losers-budget-world.mjs';
import { runHooked } from '../scripts/lib/chase-losers-run.mjs';

const SMALL = {
    initialAgents: 40,
    minAgents: 0,
    maxAgents: 120,
    worldWidth: 7200,
    worldHeight: 4050,
    initialFood: 400,
    maxFood: 900,
    juvenileTicks: 400,
};

/** @param {number} ticks the run's length @returns {import('../scripts/lib/chase-losers-budget-world.mjs').BudgetLife[]} the lives of seed 20 */
function livesOf(ticks) {
    /** @type {Record<string, any>} */
    let f = {};
    runHooked({ seed: 20, ticks, configOverrides: SMALL }, (config) => {
        f = createBudgetFeed(config, 1);
        return {
            onTick: (w) => void (w.tick > 0 && readBudgetTick(f, w)),
            afterPhysics: () => {},
            wrapPhases: (phases) => budgetPhases(f, phases),
            wrapBrain: (brain) => budgetBrain(f, brain),
        };
    });
    return finishBudgets(f);
}

describe('the budget feed on a small world', () => {
    it('follows hunters to a starved, another or no death or to the age limit, every band reconciled', () => {
        const lives = livesOf(1200);
        expect(new Set(lives.map((l) => l.fate))).toEqual(new Set(['starved', 'other', 'alive', 'censored']));
        for (const { fate, cause, born, budget, bands } of lives) {
            expect(cause === null).toBe(fate === 'censored' || fate === 'alive');
            expect(budget.age === 400).toBe(fate === 'alive');
            expect(born + budget.age <= 1200).toBe(true);
            expect(bands.reduce((ticks, band) => ticks + band.ticks, 0)).toBe(budget.age);
            expect(Math.max(...bands.map((b) => Math.abs(b.residual)))).toBeLessThan(1e-6);
        }
        expect(lives.filter((l) => l.fate === 'censored').every((l) => l.born + l.budget.age === 1200)).toBe(true);
    });

    it('reads no hunter born before burn-in, and gives one with no parent no mother', () => {
        const feed = createBudgetFeed({ seed: 1, maxAgents: 1, juvenileTicks: 400 }, 800);
        const world = {
            tick: 799,
            energy: Float64Array.of(50),
            alive: Uint8Array.of(1),
            spec: Uint8Array.of(0),
            huntBySpec: [1],
            genomeId: Float64Array.of(9),
            parentA: new Float64Array(1),
            birthSource: Uint8Array.of(SOURCE_NAMES.indexOf('floor')),
            events: createEventRing(4),
        };
        world.events.data[pushEvent(world.events, EVENT_TYPE.AGENT_BORN, 799) + EVENT.AGENT_BORN.SLOT] = 0;
        readBudgetTick(feed, world);
        expect(finishBudgets(feed)).toEqual([]);
        world.tick = 800;
        readBudgetTick(feed, world);
        const floor = { born: 800, id: 9, source: 'floor', mother: null, initial: 50, fate: 'censored', cause: null };
        expect(finishBudgets(feed)).toEqual([expect.objectContaining(floor)]);
    });

    it('books a call and a gift to the hunter that paid them, and leaves the unfollowed alone', () => {
        const feed = createBudgetFeed({ seed: 1, maxAgents: 2, juvenileTicks: 400 }, 0);
        feed.open[1] = {};
        const world = {
            energy: Float64Array.of(100, 100),
            lastLoss: new Uint8Array(2),
            lanes: { childEnergyShare: Float64Array.of(0.25, 0.25) },
            config: { meritBirthBoost: 0 },
        };
        const cost = () => void (world.energy[0]--, world.energy[1]--);
        budgetPhases(feed, { signal: cost, physics: cost }).signal(world, {});
        const given = /** @type {number[]} */ ([]);
        const brain = budgetBrain(feed, {
            childBrain: (/** @type {any} */ _w, /** @type {number} */ c) => given.push(c),
        });
        brain.childBrain(world, 0, 1);
        const row = feed.tick.subarray(FLOWS.length);
        expect([row[FLOW.calls], row[FLOW.reproduction]]).toEqual([1, 24.75]);
        expect(feed.tick.subarray(0, FLOWS.length).some((/** @type {number} */ v) => v !== 0)).toBe(false);
        expect([given, feed.motherEnergy[0]]).toEqual([[0], 99]);
    });
});
