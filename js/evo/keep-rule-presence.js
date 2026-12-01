// The keep rule's hunter-presence guard (E300): per seed, the share of trace samples from burn-in on with at least one
// hunter alive. The `alive` guard reads the last tick only, where the floor often restores hunters, so an arm that
// leaves the world hunterless for most of the run can pass it; this guard reads the run. A seed is harmed when its
// share falls by more than `PRESENCE_MARGIN` and recovered when it rises by more, and the exact test of the seed guards
// judges the two counts. Pure.

import { binomialTwoSidedP, exactWorse, leastDetectedLoss } from './binomial.js';
import { BURN_IN_TICKS } from './burn-in.js';

/** A change in a seed's hunter-presence share smaller than this counts as no move. */
export const PRESENCE_MARGIN = 0.05;

/**
 * @param {Record<string, any>} report an eval report
 * @returns {number[] | null} per seed the share of trace `hunters` samples at or after `BURN_IN_TICKS` that are above 0;
 *   null when the report has no traces, a trace has no `hunters` series, or a seed has no sample after burn-in
 */
export function presenceShares(report) {
    if (!Array.isArray(report.traces) || report.traces.some((/** @type {any} */ t) => !Array.isArray(t.hunters))) {
        return null;
    }
    /** @type {number[]} */
    const shares = [];
    for (const t of report.traces) {
        const after = t.hunters.filter(
            (/** @type {number} */ _h, /** @type {number} */ j) => (j + 1) * t.interval >= BURN_IN_TICKS,
        );
        if (after.length === 0) {
            return null;
        }
        shares.push(after.filter((/** @type {number} */ h) => h > 0).length / after.length);
    }
    return shares;
}

/**
 * @param {number} harmed seeds whose share fell by more than the margin
 * @param {number} recovered seeds whose share rose by more than the margin
 * @returns {'worse' | 'better' | 'no-harm'} the exact test read in both directions
 */
function verdictOf(harmed, recovered) {
    if (exactWorse(harmed, recovered)) {
        return 'worse';
    }
    return exactWorse(recovered, harmed) ? 'better' : 'no-harm';
}

/**
 * @param {Record<string, any>} before the reference report
 * @param {Record<string, any>} after the arm's report, on the same seeds
 * @returns {import('./keep-rule.js').Guard} the `present` guard: `worse` when more seeds lost hunter presence than gained
 *   it and the exact two-sided p is below 0.05; `unchecked` when either report lacks the hunter traces
 */
export function presenceGuard(before, after) {
    const b = presenceShares(before);
    const a = presenceShares(after);
    if (b === null || a === null) {
        return {
            name: 'present',
            verdict: 'unchecked',
            diff: null,
            low: null,
            high: null,
            smallest: null,
            smallestSeeds: null,
            note: 'the report lacks the hunter traces',
        };
    }
    const harmed = a.filter((v, i) => v < b[i] - PRESENCE_MARGIN).length;
    const recovered = a.filter((v, i) => v > b[i] + PRESENCE_MARGIN).length;
    const smallestSeeds = leastDetectedLoss(recovered, b.length - recovered);
    return {
        name: 'present',
        verdict: verdictOf(harmed, recovered),
        diff: a.reduce((s, v, i) => s + v - b[i], 0) / b.length,
        low: null,
        high: null,
        smallest: smallestSeeds === null ? null : smallestSeeds / b.length,
        smallestSeeds,
        harmed,
        recovered,
        p: binomialTwoSidedP(harmed + recovered, harmed),
    };
}
