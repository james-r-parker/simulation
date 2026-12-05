// The verdicts and the table of the energy-ledger reading, at the bars fixed in fair-chase.md ("T7j prediction and detector").

import { BIRTH_SOURCE } from '../../js/sim/hunter-ledger.js';
import { binEnergy, INCOME_TERMS, LEDGER_BINS, meanBirthEnergy, TERMS } from './energy-ledger.mjs';

/**
 * A4-income holds when the starved hunters' income is under `incomeRatio` of what the lived hunters' income per tick expects over the
 * starved hunters' own ticks; A4-burn when their spend is over `burnRatio` of it; A4-start when their mean birth energy is under
 * `startRatio` of the lived hunters'.
 */
export const LEDGER_BARS = Object.freeze({ incomeRatio: 2 / 3, burnRatio: 1.25, startRatio: 2 / 3 });

/** @typedef {{verdict: 'holds' | 'refused' | 'no data', line: string, ratio?: number}} LedgerVerdict */

/**
 * @param {import('./energy-ledger.mjs').LedgerGroup} starved the starved group
 * @param {import('./energy-ledger.mjs').LedgerGroup} lived the lived group
 * @param {[number, number]} range the terms read: from, to (exclusive)
 * @returns {{actual: number, expected: number, ratio: number} | null} the starved energy, what the lived per-tick rate expects over the
 *   starved ticks (a bin the lived group has no ticks in is left out of both), and their ratio; null when nothing is expected
 */
export function rateReading(starved, lived, [from, to]) {
    let expected = 0;
    let actual = 0;
    for (let b = 0; b < LEDGER_BINS; b++) {
        if (lived.ticks[b] > 0) {
            expected += (starved.ticks[b] * binEnergy(lived, b, from, to)) / lived.ticks[b];
            actual += binEnergy(starved, b, from, to);
        }
    }
    return expected === 0 ? null : { actual, expected, ratio: actual / expected };
}

/**
 * @param {{name: string, reading: ReturnType<typeof rateReading>, bar: string, holds: (ratio: number) => boolean}} spec the verdict
 * @returns {LedgerVerdict} the verdict
 */
function rateVerdict({ name, reading, bar, holds }) {
    if (reading === null) {
        return { verdict: 'no data', line: `${name}: no data (no lived ticks to set a rate, or a zero rate)` };
    }
    const ok = holds(reading.ratio);
    return {
        verdict: ok ? 'holds' : 'refused',
        line: `${name} ${ok ? 'holds' : 'refused'}: starved ${reading.actual.toFixed(1)} against ${reading.expected.toFixed(1)} the lived rate per tick expects over their ticks, ratio ${reading.ratio.toFixed(2)} (bar: ${bar})`,
        ratio: reading.ratio,
    };
}

/**
 * @param {import('./energy-ledger.mjs').LedgerGroup} starved the starved group
 * @param {import('./energy-ledger.mjs').LedgerGroup} lived the lived group
 * @returns {LedgerVerdict} A4-income
 */
export const verdictIncome = (starved, lived) =>
    rateVerdict({
        name: 'A4-income',
        reading: rateReading(starved, lived, [0, INCOME_TERMS]),
        bar: `under ${LEDGER_BARS.incomeRatio.toFixed(2)}`,
        holds: (r) => r < LEDGER_BARS.incomeRatio,
    });

/**
 * @param {import('./energy-ledger.mjs').LedgerGroup} starved the starved group
 * @param {import('./energy-ledger.mjs').LedgerGroup} lived the lived group
 * @returns {LedgerVerdict} A4-burn
 */
export const verdictBurn = (starved, lived) =>
    rateVerdict({
        name: 'A4-burn',
        reading: rateReading(starved, lived, [INCOME_TERMS, TERMS.length]),
        bar: `over ${LEDGER_BARS.burnRatio}`,
        holds: (r) => r > LEDGER_BARS.burnRatio,
    });

/**
 * @param {import('./energy-ledger.mjs').LedgerGroup} starved the starved group
 * @param {import('./energy-ledger.mjs').LedgerGroup} lived the lived group
 * @returns {LedgerVerdict} A4-start
 */
export function verdictStart(starved, lived) {
    const low = meanBirthEnergy(starved);
    const high = meanBirthEnergy(lived);
    if (Number.isNaN(low) || Number.isNaN(high) || high === 0) {
        return { verdict: 'no data', line: 'A4-start: no data (no births read in a group, or a zero lived mean)' };
    }
    const ratio = low / high;
    const ok = ratio < LEDGER_BARS.startRatio;
    return {
        verdict: ok ? 'holds' : 'refused',
        line: `A4-start ${ok ? 'holds' : 'refused'}: starved mean birth energy ${low.toFixed(2)} against lived ${high.toFixed(2)}, ratio ${ratio.toFixed(2)} (bar: under ${LEDGER_BARS.startRatio.toFixed(2)})`,
        ratio,
    };
}

/**
 * @param {import('./energy-ledger.mjs').LedgerReading} reading a seed's or the pooled reading
 * @returns {LedgerVerdict[]} A4-income, A4-burn and A4-start
 */
export const ledgerVerdicts = ({ starved, lived }) => [
    verdictIncome(starved, lived),
    verdictBurn(starved, lived),
    verdictStart(starved, lived),
];

const per100 = (/** @type {number} */ energy, /** @type {number} */ ticks) =>
    ticks === 0 ? '-' : ((100 * energy) / ticks).toFixed(2);
const LABELS = ['0-500', '500-1000', '1000-2000', '2000-3000'];
const SOURCE_NAMES = Object.keys(BIRTH_SOURCE);

/**
 * @param {string} name the group
 * @param {import('./energy-ledger.mjs').LedgerGroup} group its table
 * @returns {string[]} per age bin the ticks lived, income and spend per 100 ticks by term, then the birth energy and sources
 */
export function formatLedgerGroup(name, group) {
    const out = [
        `${name} ledger (${group.lives} lives): age, ticks, income per 100 ticks kill / bite / carcass, spend per 100 ticks standing / move / sprint / biteCost`,
    ];
    for (let b = 0; b < LEDGER_BINS; b++) {
        const cells = TERMS.map((_, t) => per100(binEnergy(group, b, t, t + 1), group.ticks[b]));
        out.push(
            `  ${LABELS[b].padEnd(9)} ${String(group.ticks[b]).padStart(8)}  ${cells.slice(0, INCOME_TERMS).join(' / ')}  |  ${cells.slice(INCOME_TERMS).join(' / ')}`,
        );
    }
    const sources = SOURCE_NAMES.map((n, i) => `${n} ${group.sources[i]}`).join(', ');
    out.push(
        `  birth energy mean ${Number.isNaN(meanBirthEnergy(group)) ? '-' : meanBirthEnergy(group).toFixed(2)}; sources: ${sources}`,
    );
    return out;
}
