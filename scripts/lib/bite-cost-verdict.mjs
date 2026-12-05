// The verdicts and the table of the bite-cost split, at the bars fixed in fair-chase.md ("T7l prediction and detector").

import { binEnergy, INCOME_TERMS, LEDGER_BINS, LEDGER_EDGES, TERMS } from './energy-ledger.mjs';
import { binField, fieldTotal, FIELDS, splitCheck } from './bite-cost.mjs';

/**
 * A6-miss holds when the starved hunters' recoil and strike-miss spend is over `spendRatio` of what the lived hunters' rate per tick expects
 * over the starved hunters' own ticks; A6-hold when their share of ticks holding BITE with empty jaws is over `holdRatio` of it (the
 * same weighting); A6-explains when their extra recoil and strike-miss spend is at least `explainShare` of the net-energy gap.
 */
export const BITE_COST_BARS = Object.freeze({ spendRatio: 1.5, holdRatio: 1.5, explainShare: 0.5 });

/** @typedef {{verdict: 'holds' | 'refused' | 'no data', line: string}} BiteVerdict */

const spendOf = (/** @type {import('./bite-cost.mjs').BiteGroup} */ g, /** @type {number} */ b) =>
    binField(g, b, 'recoil') + binField(g, b, 'miss');
const netOf = (/** @type {import('./energy-ledger.mjs').LedgerGroup} */ g, /** @type {number} */ b) =>
    binEnergy(g, b, 0, INCOME_TERMS) - binEnergy(g, b, INCOME_TERMS, TERMS.length);

/**
 * @param {import('./bite-cost.mjs').BiteReading} bite the bite-cost reading
 * @param {import('./energy-ledger.mjs').LedgerReading} ledger the energy-ledger reading of the same lives
 * @returns {{spend: number[], empty: number[], net: number[], ticks: number[]}} per usable bin (the lived hunters have ticks in it, in both readings)
 *   the starved hunters' actual and expected spend (`[actual, expected]`), empty-jaw ticks and net energy, and their own ticks
 */
function weigh({ starved, lived }, ledger) {
    const out = { spend: [0, 0], empty: [0, 0], net: [0, 0], ticks: [0, 0] };
    for (let b = 0; b < LEDGER_BINS; b++) {
        const [t, lt] = [binField(starved, b, 'ticks'), binField(lived, b, 'ticks')];
        const [lt2, st2] = [ledger.lived.ticks[b], ledger.starved.ticks[b]];
        if (lt > 0 && lt2 > 0) {
            out.spend[0] += spendOf(starved, b);
            out.spend[1] += (t * spendOf(lived, b)) / lt;
            out.empty[0] += binField(starved, b, 'empty');
            out.empty[1] += (t * binField(lived, b, 'empty')) / lt;
            out.net[0] += netOf(ledger.starved, b);
            out.net[1] += (st2 * netOf(ledger.lived, b)) / lt2;
            out.ticks[0] += t;
        }
    }
    return out;
}

/**
 * @param {{name: string, actual: number, expected: number, bar: number, what: string}} spec the ratio verdict
 * @returns {BiteVerdict} the verdict
 */
function ratioVerdict({ name, actual, expected, bar, what }) {
    if (!(expected > 0)) {
        return { verdict: 'no data', line: `${name}: no data (no lived ticks to set a rate, or a zero rate)` };
    }
    const ratio = actual / expected;
    const ok = ratio > bar;
    return {
        verdict: ok ? 'holds' : 'refused',
        line: `${name} ${ok ? 'holds' : 'refused'}: starved ${what} ${actual.toFixed(1)} against ${expected.toFixed(1)} the lived rate expects over their ticks, ratio ${ratio.toFixed(2)} (bar: over ${bar})`,
    };
}

/**
 * @param {{spend: number[], net: number[], ticks: number[]}} w the weighed reading
 * @returns {BiteVerdict} A6-explains
 */
function explainsVerdict({ spend, net, ticks }) {
    const name = 'A6-explains';
    if (ticks[0] === 0) {
        return { verdict: 'no data', line: `${name}: no data (no lived ticks to set a rate)` };
    }
    const gap = net[1] - net[0];
    const extra = spend[0] - spend[1];
    if (!(gap > 0)) {
        return {
            verdict: 'refused',
            line: `${name} refused: the net-energy gap is ${gap.toFixed(1)} (expected ${net[1].toFixed(1)}, starved ${net[0].toFixed(1)}), not positive, so there is nothing to explain`,
        };
    }
    const share = extra / gap;
    const ok = share >= BITE_COST_BARS.explainShare;
    return {
        verdict: ok ? 'holds' : 'refused',
        line: `${name} ${ok ? 'holds' : 'refused'}: extra recoil and strike-miss spend ${extra.toFixed(1)} against a net-energy gap of ${gap.toFixed(1)}, share ${share.toFixed(2)} (bar: at least ${BITE_COST_BARS.explainShare})`,
    };
}

/**
 * @param {import('./bite-cost.mjs').BiteReading} bite a seed's or the pooled bite-cost reading
 * @param {import('./energy-ledger.mjs').LedgerReading} ledger the energy-ledger reading of the same lives
 * @returns {BiteVerdict[]} A6-miss, A6-hold and A6-explains
 */
export function biteCostVerdicts(bite, ledger) {
    const w = weigh(bite, ledger);
    return [
        ratioVerdict({
            name: 'A6-miss',
            actual: w.spend[0],
            expected: w.spend[1],
            bar: BITE_COST_BARS.spendRatio,
            what: 'recoil and strike-miss spend',
        }),
        ratioVerdict({
            name: 'A6-hold',
            actual: w.empty[0],
            expected: w.empty[1],
            bar: BITE_COST_BARS.holdRatio,
            what: 'empty-jaw BITE ticks',
        }),
        explainsVerdict(w),
    ];
}

/**
 * @param {import('./bite-cost.mjs').BiteReading} bite the bite-cost reading
 * @param {import('./energy-ledger.mjs').LedgerReading} ledger the energy-ledger reading of the same lives
 * @returns {string} the split check line: the ledger's booked bite cost against the split totals
 */
export function formatSplitCheck(bite, ledger) {
    let booked = 0;
    for (const g of [ledger.starved, ledger.lived]) {
        for (let b = 0; b < LEDGER_BINS; b++) {
            booked += binEnergy(g, b, TERMS.length - 1, TERMS.length);
        }
    }
    const c = splitCheck(bite, booked);
    return `bite-cost split check: ${c.ok ? 'ok' : 'FAILED'}: booked ${c.booked.toFixed(3)}, split kick ${c.kick.toFixed(3)} + recoil ${c.recoil.toFixed(3)} + miss ${c.miss.toFixed(3)} = ${(c.kick + c.recoil + c.miss).toFixed(3)}, ${c.negative} negative remainders`;
}

const per100 = (/** @type {number} */ x, /** @type {number} */ ticks) =>
    ticks === 0 ? '-' : ((100 * x) / ticks).toFixed(2);
const LABELS = LEDGER_EDGES.map((e, i) => `${i === 0 ? 0 : LEDGER_EDGES[i - 1]}-${e}`);

/**
 * @param {string} name the group
 * @param {{bite: import('./bite-cost.mjs').BiteGroup, ledger: import('./energy-ledger.mjs').LedgerGroup}} group its bite-cost and ledger tables
 * @returns {string[]} per age bin the ticks, the landed kick, recoil and strike miss per 100 ticks, the empty-jaw BITE share, the recoils per 100 ticks and the net per 100 ticks
 */
export function formatBiteGroup(name, { bite, ledger }) {
    const out = [
        `${name} bite cost (${bite.lives} lives): age, ticks, per 100 ticks landed kick / recoil / strike miss | empty-jaw BITE share | recoils per 100 ticks | net per 100 ticks`,
    ];
    for (let b = 0; b < LEDGER_BINS; b++) {
        const t = binField(bite, b, 'ticks');
        const cells = FIELDS.slice(1, 4)
            .map((f) => per100(binField(bite, b, f), t))
            .join(' / ');
        const share = t === 0 ? '-' : (binField(bite, b, 'empty') / t).toFixed(3);
        out.push(
            `  ${LABELS[b].padEnd(9)} ${String(t).padStart(8)}  ${cells}  |  ${share}  |  ${per100(binField(bite, b, 'recoils'), t)}  |  ${per100(netOf(ledger, b), ledger.ticks[b])}`,
        );
    }
    return out;
}

/**
 * @param {import('./bite-cost.mjs').BiteGroup} group the group
 * @returns {{lives: number, negative: number, ticks: number[], sums: number[], total: Record<string, number>}} the group as plain JSON
 */
export function biteGroupJson(group) {
    const total = Object.fromEntries(FIELDS.map((f) => [f, fieldTotal(group, f)]));
    return {
        lives: group.lives,
        negative: group.negative,
        ticks: Array.from({ length: LEDGER_BINS }, (_, b) => binField(group, b, 'ticks')),
        sums: Array.from(group.sums),
        total,
    };
}
