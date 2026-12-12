import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { noteBudgetTick, reconcile } from '../js/evo/hunter-budget.js';
import { main, poolChaseLosers, runChaseLosers } from '../scripts/chase-losers.mjs';
import { contrastOf } from '../scripts/lib/chase-losers-match.mjs';
import { readRows } from '../scripts/lib/chase-losers-seeds.mjs';
import * as losersWorld from '../scripts/lib/chase-losers-world.mjs';
import { budgetLife } from './helpers/budget-lives.js';

vi.mock('../scripts/lib/chase-losers-world.mjs', { spy: true });
afterEach(() => void vi.restoreAllMocks());

const folder = mkdtempSync(join(tmpdir(), 'chase-seeds-'));
/** @param {string} name @param {unknown} content @returns {string} the file written */
function write(name, content) {
    const file = join(folder, name);
    writeFileSync(file, JSON.stringify(content));
    return file;
}
/** @param {number} seed @param {Record<string, number>} [over] @returns {any} a seed's row with one pair */
const rowOf = (seed, over = {}) => ({
    seed,
    jaw: { lives: [], strikes: [], endTick: 200000, burnIn: 10000, juvenileTicks: 3000, ...over },
    contrast: contrastOf([budgetLife({ id: 1 }), budgetLife({ id: 2, fate: 'alive', ticks: 3000, each: {} })]),
});

describe('chase-losers --pool', () => {
    it('reads seeds run apart to the lines one run over them prints', () => {
        const run = (/** @type {string} */ seeds) => {
            const json = join(folder, `run-${seeds}.json`);
            const lines = /** @type {string[]} */ ([]);
            const argv = `--seeds ${seeds} --ticks 30 --burn-in 0 --json ${json}`.split(' ');
            return { out: runChaseLosers(argv, (l) => lines.push(l)), lines, json };
        };
        const [both, one, two] = [run('1,2'), run('1'), run('2')];
        const lines = /** @type {string[]} */ ([]);
        const pooled = poolChaseLosers(['--pool', `${one.json},${two.json}`], (l) => lines.push(l));
        expect(pooled.lines).toEqual(both.lines.slice(-pooled.lines.length));
        expect([pooled.jawVerdicts, pooled.contrastVerdict]).toEqual([both.out.jawVerdicts, both.out.contrastVerdict]);
        expect(lines.filter((l) => /^seed /.test(l))).toEqual(['seed 1', 'seed 2']);
        expect(lines.at(-1)).toMatch(/^B1-start: no verdict: 0 of 2 seeds readable/);
        expect(JSON.parse(readFileSync(one.json, 'utf8')).seeds[0].contrast).toHaveProperty('retained', 0);
    });

    it('refuses a repeated seed, seeds run another way and a file with no seeds', () => {
        const one = write('one.json', { seeds: [rowOf(1)] });
        expect(readRows([one, write('two.json', { seeds: [rowOf(2)] })]).map((r) => r.seed)).toEqual([1, 2]);
        expect(() => readRows([one, one])).toThrow(/seed 1 is given twice/);
        expect(() => readRows([one, write('short.json', { seeds: [rowOf(3, { endTick: 9 })] })])).toThrow(
            /seed 3 ran 9 ticks.*seed 1 ran 200000 ticks/,
        );
        const before = { ...rowOf(4).contrast, survivors: undefined };
        expect(() => readRows([write('before.json', { seeds: [{ ...rowOf(4), contrast: before }] })])).toThrow(
            /seed 4 was paired without survivor reuse/,
        );
        expect(() => readRows([write('old.json', { lives: {} })])).toThrow(/old\.json holds no seeds/);
    });

    it('exits 1 on a file it cannot read', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(await main(['--pool', join(folder, 'missing.json')])).toBe(1);
    });
});

describe('a budget that does not reconcile', () => {
    it('stops the run, exits 1 and names the seed, the tick and the genome', async () => {
        const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(losersWorld.collectLosers).mockImplementation(({ seed }) => {
            const { budget } = budgetLife({ ticks: 99 });
            noteBudgetTick(budget, { closing: 0, flows: new Float64Array(16), capped: false });
            reconcile(budget, { seed, born: 12000, genome: 77 });
            throw new Error('not reached');
        });
        expect(await main('--seeds 5 --ticks 30'.split(' '))).toBe(1);
        expect(errors.mock.calls.flat().join('\n')).toMatch(/seed 5, tick 12100, genome 77/);
    });
});
