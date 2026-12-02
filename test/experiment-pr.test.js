import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { main } from '../scripts/experiment-entry.mjs';
import { LEDGER_DIR as DIR, armsOf, outputLines, pickEntry } from '../scripts/lib/experiment-pr.mjs';

const ENTRY = { id: 'E400', targets: ['eval.food_energy_per_1k', 'eval.diversity@50000'] };

describe('pickEntry', () => {
    it('finds the one ledger entry a PR adds', () => {
        expect(pickEntry(['js/sim/x.js', `${DIR}/E400.json`])).toBe(`${DIR}/E400.json`);
    });

    it('refuses none or more than one', () => {
        expect(() => pickEntry([`${DIR}/README.md`])).toThrow(/exactly one .* found none/);
        expect(() => pickEntry([`${DIR}/E1.json`, `${DIR}/E2.json`])).toThrow(/found \S+\/E1\.json/);
    });
});

describe('armsOf', () => {
    it('defaults both policies to live and keeps the targets', () => {
        expect(armsOf(ENTRY)).toEqual({
            id: 'E400',
            beforePolicy: 'live',
            afterPolicy: 'live',
            targets: ENTRY.targets,
        });
        expect(armsOf({ ...ENTRY, beforePolicy: 'baseline-v5' }).beforePolicy).toBe('baseline-v5');
    });

    it.each([
        ['a policy with a shell character', { afterPolicy: 'live; curl x' }, /afterPolicy/],
        ['a target with a space', { targets: ['eval.a b'] }, /targets\[0\]/],
        ['a bad id', { id: 'E4$(x)' }, /id/],
        ['no targets', { targets: [] }, /no targets/],
    ])('refuses %s', (_name, over, pattern) => {
        expect(() => armsOf({ ...ENTRY, ...over })).toThrow(pattern);
    });
});

describe('outputLines', () => {
    it('writes one key=value line per output', () => {
        expect(outputLines(armsOf(ENTRY)).split('\n')).toEqual([
            'id=E400',
            'before-policy=live',
            'after-policy=live',
            'targets=eval.food_energy_per_1k,eval.diversity@50000',
        ]);
    });
});

describe('experiment-entry CLI', () => {
    it('reads the added entry and prints its outputs', () => {
        /** @type {string[]} */
        const printed = [];
        const io = {
            print: (/** @type {string} */ t) => printed.push(t),
            added: () => [`${DIR}/E400.json`],
            read: () => JSON.stringify(ENTRY),
        };
        expect(main(['--base', 'abc'], io)).toBe(0);
        expect(printed[0]).toMatch(/^id=E400\n/);
    });

    it('requires --base', () => {
        expect(() => main([])).toThrow(/usage/);
    });

    it('lists the paths git added since the base by default', () => {
        const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
        expect(() => main(['--base', head])).toThrow(/found none/);
    });
});
