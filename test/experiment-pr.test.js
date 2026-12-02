import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { run } from '../scripts/experiment.mjs';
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

describe('experiment.mjs entry', () => {
    const repo = mkdtempSync(join(tmpdir(), 'exp-entry-'));
    const git = (/** @type {string[]} */ args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
    git(['init', '-q']);
    git(['config', 'user.email', 'test@example.com']);
    git(['config', 'user.name', 'test']);
    git(['commit', '-q', '--allow-empty', '-m', 'base']);
    const base = git(['rev-parse', 'HEAD']);
    mkdirSync(join(repo, DIR), { recursive: true });
    writeFileSync(join(repo, DIR, 'E400.json'), JSON.stringify(ENTRY));
    git(['add', '.']);
    git(['commit', '-q', '-m', 'entry']);

    it('prints the outputs of the entry the branch adds since the base', () => {
        /** @type {string[]} */
        const printed = [];
        expect(run(['entry', '--base', base], { root: repo, print: (t) => printed.push(t) })).toBe(0);
        expect(printed[0]).toMatch(/^id=E400\nbefore-policy=live\n/);
    });

    it('fails on a missing or malformed base and on a branch that adds no entry', () => {
        const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(run(['entry'], { root: repo, print: () => {} })).toBe(1);
        expect(run(['entry', '--base', 'main; rm'], { root: repo, print: () => {} })).toBe(1);
        expect(run(['entry', '--base', git(['rev-parse', 'HEAD'])], { root: repo, print: () => {} })).toBe(1);
        expect(quiet).toHaveBeenLastCalledWith(expect.stringMatching(/found none/));
        quiet.mockRestore();
    });
});
