import { describe, expect, it } from 'vitest';
import { FLOW } from '../js/evo/hunter-budget.js';
import { runChaseLosers } from '../scripts/chase-losers.mjs';
import { fieldTotal } from '../scripts/lib/bite-cost.mjs';
import { collectLosers } from '../scripts/lib/chase-losers-world.mjs';
import { scaleTimeout } from '../scripts/lib/test-timeout.mjs';

/** @param {import('../scripts/lib/bite-cost.mjs').BiteGroup} group @returns {{kick: number, recoil: number, miss: number, all: number}} its totals */
function totalsOf(group) {
    const [kick, recoil, miss] = /** @type {const} */ (['kick', 'recoil', 'miss']).map((field) =>
        fieldTotal(group, field),
    );
    return { kick, recoil, miss, all: kick + recoil + miss };
}

describe('runChaseLosers on a real world', () => {
    it(
        'is deterministic and prints the verdict lines the bite-kick check, the bite-cost split check and the A6 lines',
        () => {
            const argv = '--seeds 1 --ticks 4000 --burn-in 0'.split(' ');
            const lines = /** @type {string[]} */ ([]);
            const first = runChaseLosers(argv, (l) => lines.push(l));
            const again = runChaseLosers(argv, () => {});
            expect(Array.from(again.lived.chases)).toEqual(Array.from(first.lived.chases));
            expect(Array.from(again.starved.caught)).toEqual(Array.from(first.starved.caught));
            expect(lines.filter((l) => /^A3-(catch|exposure)( |:)/.test(l))).toHaveLength(2);
            expect(first.verdicts).toHaveLength(2);
            expect(lines.filter((l) => /^A5-(small|target|parent)( |:)/.test(l))).toHaveLength(3);
            expect(lines.filter((l) => /^\s*bite-kick reconstruction check:/.test(l))).toHaveLength(2);
            expect(lines.filter((l) => /^A6-(miss|hold|explains)( |:)/.test(l))).toHaveLength(3);
            expect(lines.filter((l) => /^\s*bite-cost split check: ok:/.test(l))).toHaveLength(2);
            expect(again.kicks.check).toEqual(first.kicks.check);
            expect(Array.from(again.kicks.starved.sums)).toEqual(Array.from(first.kicks.starved.sums));
            const { matched, mismatched } = first.kicks.check;
            expect(matched + mismatched).toBeGreaterThan(0);
            expect(matched).toBeGreaterThanOrEqual(0.9 * (matched + mismatched));
        },
        scaleTimeout(60000),
    );

    it(
        'splits the bite cost of the lives it budgets as the E313 reading does',
        () => {
            const { biteCost, contrast } = collectLosers({ seed: 5, ticks: 8000, burnIn: 0, configOverrides: {} });
            const split = (/** @type {'starved' | 'alive'} */ fate) => {
                const bands = Object.values(contrast.exposure).flatMap((by) => by[fate].bands);
                const of = (/** @type {string} */ name) => bands.reduce((sum, b) => sum + b.flows[FLOW[name]], 0);
                return { landed: of('landed'), recoil: of('recoil'), miss: of('miss') };
            };
            const [starved, alive] = [split('starved'), split('alive')];
            expect([contrast.fates.starved, contrast.fates.alive]).toEqual([
                biteCost.starved.lives,
                biteCost.lived.lives,
            ]);
            expect(contrast.fates.starved * contrast.fates.alive).toBeGreaterThan(0);
            const was = { starved: totalsOf(biteCost.starved), alive: totalsOf(biteCost.lived) };
            expect(alive.recoil).toBeCloseTo(was.alive.recoil, 6);
            expect(alive.landed + alive.miss).toBeCloseTo(was.alive.kick + was.alive.miss, 6);
            // E313 leaves out the tick a hunter died on; the budget holds it, so it can only be the higher.
            expect(starved.recoil).toBeGreaterThanOrEqual(was.starved.recoil - 1e-6);
            const extra = starved.landed + starved.recoil + starved.miss - was.starved.all;
            expect(extra).toBeGreaterThanOrEqual(-1e-6);
            expect(extra).toBeLessThan(0.02 * was.starved.all);
        },
        scaleTimeout(60000),
    );
});
