// The printed form of the bite-kick reading (fair-chase.md T7k): the detector's own check, the per-bin tables, the term gaps and the births.

import { BIN_COUNT } from './chase-losers.mjs';
import { COLUMNS, KICK_BARS, meanChildShare, termGaps } from './bite-kicks.mjs';

const LABELS = ['0-500', '500-1000', '1000-2000', '2000-juv'];
const WIDTH = COLUMNS.length;
const mean = (/** @type {number} */ sum, /** @type {number} */ n) => (n === 0 ? '-' : (sum / n).toFixed(3));

/**
 * @param {import('./bite-kicks.mjs').Check} check the check counts
 * @returns {string} the reconstruction check line: how many bites' recomputed kick matched the ledger's within the tolerance
 */
export function formatCheck(check) {
    const read = check.matched + check.mismatched;
    const share = read === 0 ? '-' : `${((100 * check.matched) / read).toFixed(1)}%`;
    return (
        `bite-kick reconstruction check: ${check.matched} of ${read} single bites recompute the ledger kick within ${100 * KICK_BARS.matchTolerance}% (${share}); ` +
        `excluded and counted: ${check.mismatched} mismatched, ${check.degenerate} with a non-positive factor or kick, ${check.multi} several bites by one hunter in a tick, ${check.unattributed} gains with no bite found`
    );
}

/**
 * @param {string} name the group
 * @param {import('./bite-kicks.mjs').KickGroup} group its table
 * @returns {string[]} one row per age bin: bites, mean kick, mean gain, mean biter size, victim size, fullness and kick multiplier
 */
export function formatKickGroup(name, group) {
    const out = [
        `${name}: age at bite, bites, mean kick / gain, mean biter size / victim size, mean fullness / kick multiplier`,
    ];
    for (let b = 0; b < BIN_COUNT; b++) {
        const n = group.bites[b];
        const m = (/** @type {number} */ c) => mean(group.sums[b * WIDTH + c], n);
        out.push(
            `  ${LABELS[b].padEnd(9)} ${String(n).padStart(6)}  ${m(6)} / ${m(7)}  ${m(8)} / ${m(9)}  ${m(10)} / ${m(11)}`,
        );
    }
    return out;
}

/**
 * @param {import('./bite-kicks.mjs').KickGroup} starved the starved group
 * @param {import('./bite-kicks.mjs').KickGroup} lived the lived group
 * @returns {string[]} the gap in mean log kick and in each term (starved minus lived, weighted by the starved bites), and the check that they add up
 */
export function formatGaps(starved, lived) {
    const g = termGaps(starved, lived);
    if (g === null) {
        return ['log-kick gap (starved minus lived): no age bin has both starved and lived bites'];
    }
    const f = (/** @type {number} */ x) => x.toFixed(4);
    return [
        `log-kick gap (starved minus lived, weighted by ${g.bites} starved bites in usable bins) ${f(g.logKick)} = biteCost ${f(g.biteCost)} + biter size ${f(g.biter)} + victim size ${f(g.victim)} + fullness ${f(g.fullness)} + kick multiplier ${f(g.kickMult)} (terms added ${f(g.termSum)})`,
    ];
}

/**
 * @param {string} name the group
 * @param {import('./bite-kicks.mjs').KickGroup} group the group
 * @returns {string} its births: the mean mother energy before the gift and the mean mother `childShare`
 */
export const formatBirths = (name, group) =>
    `${name} births: ${group.births.n}, mother energy before the gift ${mean(group.births.motherEnergy, group.births.n)}, mother childShare ${Number.isNaN(meanChildShare(group)) ? '-' : meanChildShare(group).toFixed(3)}`;

/**
 * @param {import('./bite-kicks.mjs').KickReading} reading a seed's or the pooled reading
 * @returns {string[]} the whole table: groups, gaps and births
 */
export function formatKickReading({ starved, lived }) {
    return [
        ...formatKickGroup('starved', starved),
        ...formatKickGroup('lived', lived),
        ...formatGaps(starved, lived),
        formatBirths('starved', starved),
        formatBirths('lived', lived),
    ];
}
