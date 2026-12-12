// Frozen readings the budget has to keep agreeing with: E313's bite-cost categories (fair-chase.md T7l), as committed with its decision, and one
// pair of hunters worked by hand.
import { readFileSync } from 'node:fs';
// reads: evals/decisions/E313-strike-misses/**
import { describe, expect, it } from 'vitest';
import { BAND_TICKS, bandsOf, createBudget, FLOW, FLOWS, noteBudgetTick } from '../js/evo/hunter-budget.js';
import { addBiteReading, createBiteReading, fieldTotal } from '../scripts/lib/bite-cost.mjs';
import { biteCostVerdicts, formatSplitCheck } from '../scripts/lib/bite-cost-verdict.mjs';
import { contrastOf, exposureOf, sharesOf } from '../scripts/lib/chase-losers-match.mjs';
import { budgetLife } from './helpers/budget-lives.js';

const FOLDER = 'evals/decisions/E313-strike-misses';
const read = (/** @type {string} */ name) => readFileSync(`${FOLDER}/${name}`, 'utf8');
/** Each seed's lives, then its starved and lived hunters' landed kicks, recoils and strike misses, as E313 read them. */
const FROZEN = /** @type {const} */ ([
    [313056, [161, 23851.804, 80680, 109834.954], [15, 8616.096, 25980, 26692.786]],
    [337535, [13, 1389.411, 3280, 3844], [0, 0, 0, 0]],
    [612370, [104, 5427.398, 44400, 75497.351], [5, 1386.047, 3380, 14347.219]],
    [446985, [275, 34977.454, 98320, 162010.504], [62, 9513.415, 16680, 55164.132]],
]);
/** The budget's name for each of E313's categories. */
const CATEGORIES = /** @type {const} */ ([
    ['kick', 'landed'],
    ['recoil', 'recoil'],
    ['miss', 'miss'],
]);

/** @param {any} json a committed reading @returns {import('../scripts/lib/bite-cost.mjs').BiteReading} its bite-cost groups */
function biteReading({ biteCost }) {
    const reading = createBiteReading();
    const group = (/** @type {any} */ g) => ({ lives: g.lives, negative: g.negative, sums: Float64Array.from(g.sums) });
    addBiteReading(reading, { starved: group(biteCost.starved), lived: group(biteCost.lived) });
    return reading;
}

describe('the E313 category totals', () => {
    it.each(FROZEN)('seed %i keeps its categories, its check and its verdicts', (seed, starved, lived) => {
        const json = JSON.parse(read(`seed-${seed}.json`));
        const reading = biteReading(json);
        const totals = (/** @type {'starved' | 'lived'} */ g) =>
            CATEGORIES.map(([field]) => Number(fieldTotal(reading[g], field).toFixed(3)));
        expect([reading.starved.lives, ...totals('starved')]).toEqual(starved);
        expect([reading.lived.lives, ...totals('lived')]).toEqual(lived);
        const text = read(`seed-${seed}.txt`);
        expect(text).toContain(formatSplitCheck(reading, json.ledger));
        for (const { line } of biteCostVerdicts(reading, json.ledger)) {
            expect(text).toContain(line);
        }
    });

    it.each(FROZEN)('seed %i reads the same through the budget, band by band', (seed, starved) => {
        const { sums } = biteReading(JSON.parse(read(`seed-${seed}.json`))).starved;
        const width = sums.length / 4;
        // One hunter lives each E313 age bin as a band and pays the whole bin in it, evenly.
        const budget = createBudget(0);
        for (let bin = 0; bin < 4; bin++) {
            const flows = new Float64Array(FLOWS.length);
            CATEGORIES.forEach(([, name], i) => (flows[FLOW[name]] = sums[bin * width + 1 + i] / BAND_TICKS));
            const paid = flows.reduce((x, y) => x + y, 0);
            for (let t = 0; t < BAND_TICKS; t++) {
                noteBudgetTick(budget, { closing: budget.energy[budget.age] - paid, flows, capped: false });
            }
        }
        const { bands } = exposureOf([{ ...budgetLife({}), budget, bands: bandsOf(budget) }]);
        CATEGORIES.forEach(([, name], i) => {
            expect(bands.map((b) => b.flows[FLOW[name]])).toHaveLength(4);
            bands.forEach((b, bin) => expect(b.flows[FLOW[name]]).toBeCloseTo(sums[bin * width + 1 + i], 4));
            expect(bands.reduce((sum, b) => sum + b.flows[FLOW[name]], 0)).toBeCloseTo(starved[1 + i], 2);
        });
    });
});

describe('a pair worked by hand', () => {
    // Both begin with 600, so they share a decile; the starved hunter dies at age 200.
    //   each tick        bite  standing  move  recoil  miss    net    closing at 200
    //   starved           1       1       0.5    1      1.5    -3     600 - 600 = 0
    //   survivor          3       1       0.75   0.25   0.5    +0.5   600 + 100 = 700
    const LIVING = { bite: 3, standing: 1, move: 0.75, recoil: 0.25, miss: 0.5 };
    const starved = budgetLife({
        id: 1,
        initial: 600,
        ticks: 200,
        each: { bite: 1, standing: 1, move: 0.5, recoil: 1, miss: 1.5 },
    });
    const survivor = budgetLife({
        id: 2,
        fate: 'alive',
        cause: null,
        initial: 600,
        ticks: 3000,
        each: LIVING,
    });

    it('splits the gap of 700 at age 200 into what each part is worth', () => {
        const { matched, anyStart, pairs } = contrastOf([starved, survivor]);
        expect(pairs.matched[0]).toMatchObject({ starved: 1, alive: 2, age: 200 });
        expect(matched).toMatchObject({ gap: 700, opening: 0, intake: 400, residual: 0 });
        expect(matched?.spend).toMatchObject({ standing: 0, move: -50, recoil: 150, miss: 200, landed: 0 });
        const shares = sharesOf(matched) ?? {};
        expect([shares.intake, shares.move, shares.recoil, shares.miss]).toEqual([4 / 7, -0.5 / 7, 1.5 / 7, 2 / 7]);
        expect(Object.values(shares).reduce((x, y) => x + y, 0)).toBeCloseTo(1, 12);
        expect(anyStart).toEqual(matched);
    });

    it('adds a richer survivor taken without the decile to the opening part alone', () => {
        // Born first and 240 richer, so the second pass takes it: the gap is 700 + 240, every other part as before.
        const rich = budgetLife({
            id: 3,
            fate: 'alive',
            cause: null,
            born: 1,
            initial: 840,
            ticks: 3000,
            each: LIVING,
        });
        const { matched, anyStart } = contrastOf([starved, survivor, rich]);
        expect([matched?.gap, matched?.opening]).toEqual([700, 0]);
        expect([anyStart?.gap, anyStart?.opening, anyStart?.intake]).toEqual([940, 240, 400]);
        expect(anyStart?.spend).toEqual(matched?.spend);
    });
});
