import { describe, expect, it } from 'vitest';
import {
    BAND_TICKS,
    bandsOf,
    createBudget,
    fateOf,
    FLOW,
    FLOWS,
    noteBudgetTick,
    RESIDUAL_LIMIT,
    reconcile,
    spanOf,
} from '../../js/evo/hunter-budget.js';

const LIFE = { seed: 7, born: 10000, genome: 42 };

/** @param {Record<string, number>} [named] @returns {Float64Array} a row of flows */
function row(named = {}) {
    const flows = new Float64Array(FLOWS.length);
    for (const [name, value] of Object.entries(named)) {
        flows[FLOW[name]] = value;
    }
    return flows;
}

/** Lives `ticks` ticks paying `named` on each; the closing energy falls by `drop` a tick. */
function live(
    /** @type {import('../../js/evo/hunter-budget.js').Budget} */ budget,
    /** @type {number} */ ticks,
    { named = /** @type {Record<string, number>} */ ({ standing: 1 }), drop = 1 } = {},
) {
    for (let t = 0; t < ticks; t++) {
        noteBudgetTick(budget, { closing: budget.energy[budget.age] - drop, flows: row(named), capped: false });
    }
    return budget;
}

describe('bands', () => {
    it('are whole every 250 ticks, then the partial band the life ended in', () => {
        const bands = bandsOf(live(createBudget(2000), 620));
        expect(BAND_TICKS).toBe(250);
        expect(bands.map((b) => [b.from, b.to, b.ticks])).toEqual([
            [0, 250, 250],
            [250, 500, 250],
            [500, 620, 120],
        ]);
        expect(bands.map((b) => [b.opening, b.closing])).toEqual([
            [2000, 1750],
            [1750, 1500],
            [1500, 1380],
        ]);
        expect(bands.map((b) => b.flows[FLOW.standing])).toEqual([250, 250, 120]);
    });

    it('have no empty band when the life ends on an edge, and none for a life with no tick', () => {
        expect(bandsOf(live(createBudget(900), 500))).toHaveLength(2);
        expect(bandsOf(createBudget(900))).toEqual([]);
    });

    it('count the ticks an intake filled the store, and throw on a span the life does not cover', () => {
        const budget = live(createBudget(900), 10);
        noteBudgetTick(budget, { closing: 890, flows: row(), capped: true });
        expect([spanOf(budget, 0, 11).capped, spanOf(budget, 0, 10).capped]).toEqual([1, 0]);
        expect(() => spanOf(budget, 0, 12)).toThrow(/no span 0 to 12 in a life of 11 ticks/);
    });

    it('match a naive sum of the ticks, at any age, past the first allocation', () => {
        const budget = createBudget(5000);
        const naive = /** @type {number[]} */ ([]);
        for (let t = 0; t < 1200; t++) {
            const spent = (t * 7) % 5;
            naive.push(spent);
            noteBudgetTick(budget, {
                closing: budget.energy[budget.age] - spent,
                flows: row({ move: spent }),
                capped: t % 100 === 0,
            });
        }
        const sum = (/** @type {number} */ a, /** @type {number} */ b) => naive.slice(a, b).reduce((x, y) => x + y, 0);
        for (const [from, to] of [
            [0, 1],
            [0, 837],
            [255, 513],
            [0, 1200],
        ]) {
            const span = spanOf(budget, from, to);
            expect(span.flows[FLOW.move]).toBe(sum(from, to));
            expect(span.closing).toBe(5000 - sum(0, to));
        }
        expect(spanOf(budget, 0, 1200).capped).toBe(12);
    });

    it('refuse an age the life did not reach', () => {
        expect(() => spanOf(live(createBudget(100), 10), 0, 11)).toThrow(/no span 0 to 11 in a life of 10 ticks/);
    });
});

describe('reconcile', () => {
    it('accepts a life whose named flows add up, over every category', () => {
        const budget = createBudget(1000);
        const named = Object.fromEntries(FLOWS.map((name) => [name, 1]));
        live(budget, 300, { named, drop: 12 - 4 });
        expect(reconcile(budget, LIFE).map((b) => b.residual)).toEqual([0, 0]);
    });

    it('credits what a full store kept and counts the tick, and throws on crediting what was offered', () => {
        const meal = (/** @type {number} */ credited) => {
            const budget = createBudget(1900);
            noteBudgetTick(budget, { closing: 2000, flows: row({ kill: credited }), capped: true });
            return budget;
        };
        const [band] = reconcile(meal(100), LIFE);
        expect([band.flows[FLOW.kill], band.capped]).toEqual([100, 1]);
        expect(() => reconcile(meal(300), LIFE)).toThrow(/reconciliation failed/);
    });

    it('keeps the energy a dying body held out of its spending, and throws when the freed slot is read instead', () => {
        const held = live(createBudget(600), 100);
        held.reset = held.energy[held.age];
        expect(reconcile(held, LIFE)[0]).toMatchObject({ closing: 500, residual: 0 });
        const freed = live(createBudget(600), 99);
        noteBudgetTick(freed, { closing: 0, flows: row({ standing: 1 }), capped: false });
        expect(() => reconcile(freed, LIFE)).toThrow(/tick 10100, genome 42: age 0 to 100/);
    });

    it('throws on a cost booked twice, naming the seed, tick, genome and band', () => {
        const budget = live(createBudget(1500), 260);
        noteBudgetTick(budget, {
            closing: budget.energy[260] - 20,
            flows: row({ recoil: 20, miss: 20 }),
            capped: false,
        });
        expect(() => reconcile(budget, LIFE)).toThrow(
            /seed 7, tick 10261, genome 42: age 250 to 261 leaves 1\.8182 energy per tick unexplained/,
        );
    });

    it('throws on a loss no flow names, and never books it to the misses', () => {
        const budget = live(createBudget(1500), 250, { named: { miss: 1 }, drop: 2 });
        expect(bandsOf(budget)[0]).toMatchObject({ residual: -250 });
        expect(bandsOf(budget)[0].flows[FLOW.miss]).toBe(250);
        expect(() => reconcile(budget, LIFE)).toThrow(/-1\.0000 energy per tick/);
    });

    it('checks the partial band alone, so a short one is not hidden by the whole ones', () => {
        const budget = live(createBudget(3000), 1000);
        live(budget, 10, { named: {}, drop: 0.05 });
        expect(() => reconcile(budget, LIFE)).toThrow(/age 1000 to 1010/);
    });

    it('allows up to the limit and no NaN', () => {
        const within = live(createBudget(3000), 250, { named: {}, drop: RESIDUAL_LIMIT * 0.99 });
        expect(() => reconcile(within, LIFE)).not.toThrow();
        const over = live(createBudget(3000), 250, { named: {}, drop: RESIDUAL_LIMIT * 1.01 });
        expect(() => reconcile(over, LIFE)).toThrow();
        const broken = live(createBudget(3000), 5, { named: { move: NaN } });
        expect(() => reconcile(broken, LIFE)).toThrow(/NaN energy per tick/);
    });
});

describe('fateOf', () => {
    const limit = 3000;
    it('is starved or other for a death before the limit, and alive at it whatever followed', () => {
        expect(fateOf({ age: 2999, limit, death: 'starved' })).toBe('starved');
        expect(fateOf({ age: 2999, limit, death: 'other' })).toBe('other');
        expect(fateOf({ age: 3000, limit, death: null })).toBe('alive');
        expect(fateOf({ age: 3000, limit, death: 'starved' })).toBe('alive');
    });
    it('is censored for a life the run ended on, never alive', () => {
        expect(fateOf({ age: 2999, limit, death: null })).toBe('censored');
    });
});
