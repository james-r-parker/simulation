// The verdicts and the text of the matched contrast (fair-chase.md, "Hunter survival before tuning"), at the bars written there before any run.
//
// Prediction: pairing on birth energy takes at least a quarter off the median per-seed closing gap that the same starved hunters show when paired
// without it. It is read on `CONTRAST_BARS.seeds` readable seeds, three quarters of them agreeing in direction; fewer, or a split, is
// no verdict. A seed is one reading however often its survivors are reused; `READABLE` says which seeds count. If it holds, the start is the lead and maternal condition is read next. If it is refused, the next reading is the part of the
// matched gap that leads in three quarters of the readable seeds, when one does. Neither outcome changes a default.

import { BAND_TICKS, FATES, FLOWS, SPEND } from '../../js/evo/hunter-budget.js';
import { quantile } from '../../js/evo/metrics-stats.js';
import { READABLE, sharesOf } from './chase-losers-match.mjs';

/** The bars of the doc: the least fall of the median gap, the readable seeds needed and the share of them that has to agree. */
export const CONTRAST_BARS = Object.freeze({ reduction: 0.25, seeds: 12, agree: 0.75 });

/** @typedef {import('./chase-losers-match.mjs').SeedContrast} SeedContrast */
/** @typedef {{verdict: 'holds' | 'refused' | 'no verdict', line: string}} ContrastVerdict */

const fixed = (/** @type {number | null} */ x, digits = 1) => (x === null ? '-' : x.toFixed(digits));
const median = (/** @type {number[]} */ values) => quantile(values, 0.5);

/**
 * @param {SeedContrast} contrast a readable seed's contrast
 * @returns {string | null} the part of its matched gap, other than the start, that is largest and positive (ties to the first in order); null when none is positive
 */
export function leaderOf({ matched }) {
    if (matched === null) {
        return null;
    }
    const parts = [['intake', matched.intake], ...SPEND.map((name) => [name, matched.spend[name]])];
    const [name, value] = parts.reduce((best, part) => (part[1] > best[1] ? part : best));
    return /** @type {number} */ (value) > 0 ? /** @type {string} */ (name) : null;
}

/**
 * @param {SeedContrast[]} readable the readable seeds
 * @returns {string} what to read next when the start is not the lead
 */
function nextLead(readable) {
    const leaders = readable.map(leaderOf);
    const counts = [...new Set(leaders)].map((name) => ({ name, n: leaders.filter((l) => l === name).length }));
    const top = counts.reduce((best, entry) => (entry.n > best.n ? entry : best));
    const leads = top.name !== null && top.n >= CONTRAST_BARS.agree * readable.length;
    return leads
        ? `${top.name} leads the matched gap in ${top.n} of ${readable.length} readable seeds: read it next`
        : `no part of the matched gap leads in three quarters of the readable seeds (best ${top.name ?? 'none'}, ${top.n} of ${readable.length})`;
}

/**
 * @param {SeedContrast[]} seeds the seeds' contrasts
 * @returns {ContrastVerdict} whether the start explains the gap, and what to read next
 */
export function startVerdict(seeds) {
    const name = 'B1-start';
    const readable = seeds.filter((seed) => seed.readable);
    const need = CONTRAST_BARS.seeds;
    if (readable.length < need) {
        const line = `${name}: no verdict: ${readable.length} of ${seeds.length} seeds readable (bar: ${need}; a seed needs ${READABLE.pairs} pairs, ${READABLE.retained} of its starved hunters matched and ${READABLE.survivors} distinct survivors)`;
        return { verdict: 'no verdict', line };
    }
    const gaps = readable.map(({ matched, anyStart }) => [
        /** @type {any} */ (matched).gap,
        /** @type {any} */ (anyStart).gap,
    ]);
    const [close, any] = [median(gaps.map((g) => g[0])), median(gaps.map((g) => g[1]))];
    const detail = `median closing gap ${fixed(close)} matched on birth energy against ${fixed(any)} without`;
    if (!(any > 0)) {
        return {
            verdict: 'no verdict',
            line: `${name}: no verdict: ${detail}: the gap is not positive, so it has no ratio`,
        };
    }
    const falls = gaps.filter(([m, a]) => m < a).length;
    const rises = gaps.filter(([m, a]) => m > a).length;
    const reduction = 1 - close / any;
    const text = `${detail}, reduction ${fixed(reduction, 2)} (bar: at least ${CONTRAST_BARS.reduction}); the gap falls on ${falls} and rises on ${rises} of ${readable.length} readable seeds`;
    if (Math.max(falls, rises) < CONTRAST_BARS.agree * readable.length) {
        return { verdict: 'no verdict', line: `${name}: no verdict: ${text}: the seeds do not agree` };
    }
    if (reduction >= CONTRAST_BARS.reduction && falls > rises) {
        return { verdict: 'holds', line: `${name} holds: ${text}; next: maternal condition (lineage-outcomes.md)` };
    }
    return { verdict: 'refused', line: `${name} refused: ${text}; next: ${nextLead(readable)}` };
}

/**
 * @param {string} name the pass
 * @param {import('./chase-losers-match.mjs').GapSplit | null} split its mean split
 * @returns {string} the gap and its parts in energy, each with its share of the gap when the gap is positive
 */
function formatSplit(name, split) {
    if (split === null) {
        return `${name}: no pairs`;
    }
    const shares = sharesOf(split);
    const parts = Object.entries({ opening: split.opening, intake: split.intake, ...split.spend });
    const cell = (/** @type {[string, number]} */ [part, value]) =>
        `${part} ${fixed(value)}${shares === null ? '' : ` (${fixed(shares[part], 2)})`}`;
    const note = shares === null ? ' (not positive, so no shares)' : '';
    return `${name}: closing gap ${fixed(split.gap)}${note} = ${parts.map(cell).join(' + ')}`;
}

/**
 * @param {SeedContrast} contrast a seed's contrast
 * @returns {string[]} its counts, starts and both passes
 */
export function formatContrast(contrast) {
    const { fates, pairs, retained, survivors, readable, startGap, unpaired, matched, anyStart } = contrast;
    return [
        `hunter budget lives: ${FATES.map((fate) => `${fates[fate]} ${fate}`).join(', ')} (other and censored are left out); every band reconciled`,
        `birth energy: survivors have ${fixed(startGap.gap)} more than starved hunters of their source before matching (${startGap.lives} lives); ${unpaired.lives} starved left unpaired, mean birth energy ${fixed(unpaired.initial)}`,
        `pairs ${pairs.matched.length}, ${fixed(retained, 2)} of the starved hunters, on ${survivors.matched.distinct} distinct survivors, one used at most ${survivors.matched.most} times (any birth energy: ${survivors.anyStart.distinct}, ${survivors.anyStart.most}): ${readable ? 'readable' : 'not readable'}`,
        formatSplit('matched on birth energy', matched),
        formatSplit('same starved, any birth energy', anyStart),
    ];
}

/**
 * @param {import('./chase-losers-match.mjs').Exposure} exposure a group's bands
 * @param {string} label the group
 * @returns {string[]} per age band its ticks and every flow per 100 ticks
 */
function formatExposure(exposure, label) {
    return exposure.bands.map(({ ticks, flows }, i) => {
        const cells = flows.map((value) => fixed((100 * value) / ticks, 1)).join(' / ');
        const ages = `${i * BAND_TICKS}-${(i + 1) * BAND_TICKS}`;
        return `  ${label.padEnd(8)} ${ages.padEnd(9)} ${String(ticks).padStart(7)}  ${cells}`;
    });
}

/**
 * @param {SeedContrast} contrast a seed's contrast
 * @returns {string[]} per birth source, the two groups' flows per 100 ticks by age band
 */
export function formatRates({ exposure }) {
    return Object.entries(exposure).flatMap(([source, { starved, alive }]) => [
        `${source} (${starved.lives} starved, ${alive.lives} alive): group, age, ticks, per 100 ticks ${FLOWS.join(' / ')}`,
        ...formatExposure(starved, 'starved'),
        ...formatExposure(alive, 'alive'),
    ]);
}
