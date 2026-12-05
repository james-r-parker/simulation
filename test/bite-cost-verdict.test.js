import { describe, expect, it } from 'vitest';
import { createBiteReading, WIDTH } from '../scripts/lib/bite-cost.mjs';
import {
    biteCostVerdicts,
    biteGroupJson,
    formatBiteGroup,
    formatSplitCheck,
} from '../scripts/lib/bite-cost-verdict.mjs';
import { createLedgerReading, TERMS } from '../scripts/lib/energy-ledger.mjs';

/** @param {import('../scripts/lib/bite-cost.mjs').BiteGroup} g @param {number} bin @param {Record<string, number>} v */
function setBite(g, bin, v) {
    const names = ['ticks', 'kick', 'recoil', 'miss', 'empty', 'recoils'];
    for (const [k, x] of Object.entries(v)) {
        g.sums[bin * WIDTH + names.indexOf(k)] = x;
    }
}
/** @param {import('../scripts/lib/energy-ledger.mjs').LedgerGroup} g @param {number} bin @param {number} ticks @param {number} income @param {number} spend */
function setLedger(g, bin, ticks, income, spend) {
    g.ticks[bin] = ticks;
    g.terms[bin * TERMS.length] = income;
    g.terms[bin * TERMS.length + 3] = spend;
}

/** One bin: lived 1000 ticks, spend 10 and 100 empty ticks, net 0; starved 500 ticks with the given spend, empty and net.
 * @param {{spend: number, empty: number, net: number}} o */
function reading({ spend, empty, net }) {
    const bite = createBiteReading();
    const ledger = createLedgerReading();
    setBite(bite.lived, 0, { ticks: 1000, recoil: 5, miss: 5, empty: 100 });
    setBite(bite.starved, 0, { ticks: 500, recoil: spend / 2, miss: spend / 2, empty });
    setLedger(ledger.lived, 0, 1000, 100, 100);
    setLedger(ledger.starved, 0, 500, 50 + net, 50);
    return { bite, ledger };
}
const run = (/** @type {any} */ r) => biteCostVerdicts(r.bite, r.ledger);

describe('biteCostVerdicts', () => {
    it('holds A6-miss and A6-hold above 1.5 times the weighted rate, and A6-explains from half the gap', () => {
        // expected spend 5, empty 50, net 0; starved: spend 20 (ratio 4), empty 100 (2), net -30 -> gap 30, extra 15 = 0.5
        const [miss, hold, explains] = run(reading({ spend: 20, empty: 100, net: -30 }));
        expect([miss.verdict, hold.verdict, explains.verdict]).toEqual(['holds', 'holds', 'holds']);
        expect(miss.line).toMatch(/^A6-miss holds: .*ratio 4\.00/);
    });
    it('refuses at or under the bars and when the extra spend is under half the gap', () => {
        const [miss, hold, explains] = run(reading({ spend: 7.5, empty: 75, net: -40 }));
        expect([miss.verdict, hold.verdict, explains.verdict]).toEqual(['refused', 'refused', 'refused']);
        expect(explains.line).toMatch(/share 0\.06/);
    });
    it('refuses A6-explains with a stated reason when the net gap is not positive', () => {
        const [, , explains] = run(reading({ spend: 20, empty: 100, net: 10 }));
        expect(explains.verdict).toBe('refused');
        expect(explains.line).toMatch(/not positive/);
    });
    it('reads no data without lived ticks, or a zero lived rate', () => {
        const none = run({ bite: createBiteReading(), ledger: createLedgerReading() });
        expect(none.map((v) => v.verdict)).toEqual(['no data', 'no data', 'no data']);
        const r = reading({ spend: 20, empty: 100, net: -30 });
        setBite(r.bite.lived, 0, { recoil: 0, miss: 0, empty: 0 });
        expect(
            run(r)
                .map((v) => v.verdict)
                .slice(0, 2),
        ).toEqual(['no data', 'no data']);
    });
    it('weights the lived rate by the starved ticks per bin and drops bins without lived ticks', () => {
        const r = reading({ spend: 20, empty: 100, net: -30 });
        // bin 1: starved only; its spend must not count
        setBite(r.bite.starved, 1, { ticks: 9000, recoil: 9000, miss: 0, empty: 9000 });
        setLedger(r.ledger.starved, 1, 9000, 0, 9000);
        // bin 2: lived has a higher rate, starved ticks 100 -> expected adds 100 * 0.02
        setBite(r.bite.lived, 2, { ticks: 10, recoil: 0.2, miss: 0, empty: 0 });
        setBite(r.bite.starved, 2, { ticks: 100, recoil: 2, miss: 0, empty: 0 });
        setLedger(r.ledger.lived, 2, 10, 0, 0);
        setLedger(r.ledger.starved, 2, 100, 0, 0);
        const [miss] = run(r);
        expect(miss.line).toMatch(/starved recoil and strike-miss spend 22\.0 against 7\.0 .*ratio 3\.14/);
    });
});

describe('formatting', () => {
    it('prints the split check and the table, and the pooled JSON', () => {
        const r = reading({ spend: 20, empty: 100, net: -30 });
        setLedger(r.ledger.starved, 0, 500, 0, 0);
        r.ledger.starved.terms[6] = 20;
        r.ledger.lived.terms[6] = 10;
        expect(formatSplitCheck(r.bite, r.ledger)).toMatch(
            /split check: ok: booked 30\.000, .* recoil 15\.000 \+ miss 15\.000/,
        );
        const lines = formatBiteGroup('starved', { bite: r.bite.starved, ledger: r.ledger.starved });
        expect(lines).toHaveLength(5);
        expect(lines[1]).toMatch(/0-500 +500 +0\.00 \/ 2\.00 \/ 2\.00 {2}\| {2}0\.200/);
        expect(biteGroupJson(r.bite.starved).total).toMatchObject({ ticks: 500, recoil: 10, empty: 100 });
        expect(
            formatBiteGroup('lived', { bite: createBiteReading().lived, ledger: createLedgerReading().lived })[1],
        ).toMatch(/- \/ - \/ -/);
    });
});
