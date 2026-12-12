import { beforeAll, describe, expect, it } from 'vitest';
import { FLOW, spanOf } from '../js/evo/hunter-budget.js';
import { hashWorld } from '../js/sim/world-hash.js';
import { scaleTimeout } from '../scripts/lib/test-timeout.mjs';
import {
    budgetBrain,
    budgetPhases,
    createBudgetFeed,
    finishBudgets,
    readBudgetTick,
} from '../scripts/lib/chase-losers-budget-world.mjs';
import { runHooked } from '../scripts/lib/chase-losers-run.mjs';

const RUN = { seed: 1, ticks: 6000 };
const noop = () => {};

/**
 * Runs a seed with the budget feed alone.
 * @param {{seed: number, ticks: number}} run the run
 * @param {(world: Record<string, any>, feed: Record<string, any>) => void} [meddle] called after each tick is read
 * @returns {{world: Record<string, any>, lives: import('../scripts/lib/chase-losers-budget-world.mjs').BudgetLife[]}} the world and the lives
 */
function runBudget(run, meddle = noop) {
    /** @type {Record<string, any>} */
    let f = {};
    const { world } = runHooked(run, (config) => {
        f = createBudgetFeed(config, 1);
        return {
            onTick: (w) => {
                if (w.tick > 0) {
                    readBudgetTick(f, w);
                    meddle(w, f);
                }
            },
            afterPhysics: noop,
            wrapPhases: (phases) => budgetPhases(f, phases),
            wrapBrain: (brain) => budgetBrain(f, brain),
        };
    });
    return { world, lives: finishBudgets(f) };
}

describe('the budget feed on a real world', () => {
    /** @type {import('../scripts/lib/chase-losers-budget-world.mjs').BudgetLife[]} */
    let lives = [];
    /** @type {Record<string, any>} */
    let world = {};
    beforeAll(() => {
        ({ lives, world } = runBudget(RUN));
    }, scaleTimeout(60000));

    it(
        'leaves the world as a plain run steps it',
        () => {
            const plain = runHooked(RUN, () => ({ onTick: noop, afterPhysics: noop }));
            expect(hashWorld(/** @type {any} */ (world))).toBe(hashWorld(/** @type {any} */ (plain.world)));
        },
        scaleTimeout(60000),
    );

    it('reconciles every hunter life to rounding, with the costs a life can meet all met', () => {
        const total = (/** @type {number} */ flow) =>
            lives.reduce((sum, { budget }) => sum + spanOf(budget, 0, budget.age).flows[flow], 0);
        const met = [
            'kill',
            'bite',
            'standing',
            'move',
            'landed',
            'recoil',
            'miss',
            'reproduction',
            'impact',
            'attacked',
        ];
        expect(met.filter((name) => !(total(FLOW[name]) > 0))).toEqual([]);
        expect(Math.max(...lives.flatMap((l) => l.bands.map((b) => Math.abs(b.residual))))).toBeLessThan(1e-6);
    });

    it('opens a life on the share of its mother that the birth gave, and ends a starved one at 0', () => {
        for (const { mother, initial, fate, budget } of lives) {
            expect(initial).toBeGreaterThan(0);
            expect(/** @type {number} */ (mother)).toBeGreaterThan(initial);
            expect(fate === 'starved' ? budget.energy[budget.age] : 0).toBe(0);
        }
        expect(new Set(lives.map((l) => l.fate)).has('starved')).toBe(true);
    });

    it(
        'stops naming the seed, tick and genome when energy leaves a hunter outside the sim rules',
        () => {
            let robbed = 0;
            const run = () =>
                runBudget(RUN, (w, feed) => {
                    const slot = feed.open.findIndex(
                        (/** @type {any} */ life) => life !== null && life.budget.age === 3,
                    );
                    if (robbed === 0 && slot >= 0) {
                        robbed = w.genomeId[slot];
                        w.energy[slot] -= 100;
                    }
                });
            expect(run).toThrow(/reconciliation failed: seed \d+, tick \d+, genome \d+: age 0 to/);
            expect(robbed).toBeGreaterThan(0);
        },
        scaleTimeout(60000),
    );
});
