// Hand-made hunter lives for the budget contrast's tests: `noteBudgetTick` is called once an age, so a life's numbers can be checked on paper.

import { bandsOf, createBudget, FLOW, FLOWS, INTAKE, noteBudgetTick } from '../../js/evo/hunter-budget.js';

/** @typedef {import('../../scripts/lib/chase-losers-budget-world.mjs').BudgetLife} BudgetLife */

/**
 * @param {Partial<BudgetLife> & {ticks?: number, each?: Record<string, number>}} spec the life: `ticks` long, with the flows `each` on every tick
 * @returns {BudgetLife} the life, whose closing energy is what its flows leave
 */
export function budgetLife({ ticks = 100, each = { standing: 1 }, ...over }) {
    const { initial = 1000 } = over;
    const budget = createBudget(initial);
    const flows = new Float64Array(FLOWS.length);
    let net = 0;
    for (const [name, value] of Object.entries(each)) {
        flows[FLOW[name]] = value;
        net += INTAKE.includes(name) ? value : -value;
    }
    for (let t = 1; t <= ticks; t++) {
        noteBudgetTick(budget, { closing: initial + t * net, flows, capped: false });
    }
    return {
        born: 10000,
        id: 1,
        source: 'split',
        mother: 0,
        initial,
        fate: 'starved',
        cause: 'starvation',
        budget,
        bands: bandsOf(budget),
        ...over,
    };
}
