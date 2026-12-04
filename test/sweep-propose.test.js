import { describe, expect, it } from 'vitest';
import { main } from '../scripts/sweep.mjs';
import { propose } from '../scripts/lib/sweep-git.mjs';
import {
    branchName,
    editDefault,
    nextSeasons,
    pinGolden,
    proposalBody,
    proposalTitle,
    sweepTable,
} from '../scripts/lib/sweep-propose.mjs';

const verdict = (/** @type {string} */ v, /** @type {string[]} */ worse = []) => ({
    level: 0.975,
    family: 2,
    primary: { metric: 'eval.food_energy_per_1k', verdict: v, effect: 0.3 },
    worse,
    better: [],
});
const file = {
    version: 1,
    date: '2026-12-05',
    key: 'foodPatchRegrow',
    default: 0.0005,
    primary: 'eval.food_energy_per_1k',
    policy: 'map-elites-v6',
    ticks: 200000,
    winner: 0.0006,
    results: [
        { value: 0.0006, explore: verdict('better'), candidate: true, confirm: verdict('better'), winner: true },
        {
            value: 0.0004,
            explore: verdict('worse', ['eval.median_lifespan']),
            candidate: false,
            confirm: null,
            winner: false,
        },
    ],
};
const SEASONS = JSON.stringify([
    { season: 12, rulesHash: 'aaa', layout: { name: 'x' }, opened: '2026-11-21', major: 12 },
    { season: 13, rulesHash: 'bbb', layout: { name: 'x' }, opened: '2026-11-29', major: 13 },
]);

describe('editDefault', () => {
    const source = '    foodPatchRegrow: 0.0005, // new: rate\n    other: 1,\n';

    it('changes the one line and keeps its comment', () => {
        expect(editDefault(source, { key: 'foodPatchRegrow', from: 0.0005, to: 0.0006 })).toBe(
            '    foodPatchRegrow: 0.0006, // new: rate\n    other: 1,\n',
        );
    });

    it('refuses when the default moved or the key is not on one line', () => {
        expect(() => editDefault(source, { key: 'foodPatchRegrow', from: 0.0007, to: 1 })).toThrow('need 1');
        expect(() => editDefault(source, { key: 'missing', from: 1, to: 2 })).toThrow('need 1');
    });
});

describe('pinGolden', () => {
    const golden = JSON.stringify({
        cases: [{ name: 'default', worldHash: 'a' }],
        shortCases: [{ name: 'default', worldHash: 'b' }],
    });

    it('pins each case in order', () => {
        const next = JSON.parse(pinGolden(golden, { cases: ['x'], shortCases: ['y'] }));
        expect([next.cases[0].worldHash, next.shortCases[0].worldHash]).toEqual(['x', 'y']);
    });

    it('refuses a different number of hashes', () => {
        expect(() => pinGolden(golden, { cases: [], shortCases: ['y'] })).toThrow('cases');
    });
});

describe('nextSeasons', () => {
    it('moves the newest season in place while it has no release', () => {
        const next = JSON.parse(nextSeasons(SEASONS, { rulesHash: 'ccc', tags: ['v12.0.0'], today: '2026-12-05' }));
        expect(next).toHaveLength(2);
        expect(next[1].rulesHash).toBe('ccc');
    });

    it('adds the next season when the newest has a release', () => {
        const next = JSON.parse(nextSeasons(SEASONS, { rulesHash: 'ccc', tags: ['v13.0.0'], today: '2026-12-05' }));
        expect(next[2]).toEqual({
            season: 14,
            rulesHash: 'ccc',
            layout: { name: 'x' },
            opened: '2026-12-05',
            major: 14,
        });
    });
});

describe('the proposal text', () => {
    it('has a breaking subject, the branch prefix and the sweep table', () => {
        expect(proposalTitle(file)).toMatch(/^feat\(sim\)!: sweep foodPatchRegrow 0\.0005 -> 0\.0006/);
        expect(branchName('k', '2026-12-05')).toBe('chore/sweep-k-2026-12-05');
        const table = sweepTable(file);
        expect(table).toHaveLength(4);
        expect(table[3]).toContain('not run');
        const blank = { ...file.results[0], explore: { ...verdict('better'), primary: null } };
        expect(sweepTable({ results: [blank] })[2]).toContain('| - -');
        expect(table[3]).toContain('worse: eval.median_lifespan');
        expect(proposalBody(file, { sweepFile: 'evals/sweeps/f.json', rulesHash: 'ccc' })).toContain('rulesHash in');
    });
});

describe('propose', () => {
    /** @returns {{deps: any, calls: string[], files: Map<string, string>}} fakes that record every call */
    function fakes() {
        const calls = /** @type {string[]} */ ([]);
        const files = new Map([
            ['/t/js/sim/config-defaults.js', '    foodPatchRegrow: 0.0005, // c\n'],
            [
                '/t/test/sim/golden.json',
                JSON.stringify({ cases: [{ worldHash: 'a' }], shortCases: [{ worldHash: 'b' }] }),
            ],
            ['/t/library/seasons.json', SEASONS],
        ]);
        const deps = {
            git: (/** @type {string[]} */ args) => (
                calls.push(`git ${args.join(' ')}`),
                args[0] === 'tag' ? 'v1.0.0\n' : ''
            ),
            gh: (/** @type {string[]} */ args) => (
                calls.push(`gh ${args.slice(0, 3).join(' ')}`),
                'https://github.com/x/y/pull/1\n'
            ),
            pin: () => ({ rulesHash: 'ccc', cases: ['x'], shortCases: ['y'] }),
            fs: {
                read: (/** @type {string} */ path) => /** @type {string} */ (files.get(path)),
                write: (/** @type {string} */ path, /** @type {string} */ body) => void files.set(path, body),
            },
            tempDir: () => '/t',
            today: '2026-12-05',
            print: () => {},
        };
        return { deps, calls, files };
    }

    it('makes one commit on a new branch from origin/main and opens a draft PR', () => {
        const { deps, calls, files } = fakes();
        const result = propose(file, deps);
        expect(result).toMatchObject({ proposed: true, branch: 'chore/sweep-foodPatchRegrow-2026-12-05' });
        expect(calls.filter((c) => c.startsWith('git commit'))).toHaveLength(1);
        expect(calls).toContain('git worktree add -b chore/sweep-foodPatchRegrow-2026-12-05 /t origin/main');
        expect(calls.some((c) => c.startsWith('git push -u origin chore/sweep-'))).toBe(true);
        expect(calls).toContain('gh pr create --draft');
        expect(calls.at(-1)).toBe('git worktree remove --force /t');
        expect(files.get('/t/js/sim/config-defaults.js')).toContain('foodPatchRegrow: 0.0006,');
        expect(JSON.parse(files.get('/t/library/seasons.json') ?? '')[1].rulesHash).toBe('ccc');
        expect(files.has('/t/evals/sweeps/foodPatchRegrow-2026-12-05.json')).toBe(true);
    });

    it('opens nothing when no value won, and never touches git', () => {
        const { deps, calls } = fakes();
        expect(propose({ ...file, winner: null }, deps)).toEqual({ proposed: false });
        expect(calls).toEqual([]);
    });

    it('removes the worktree even when the edit fails', () => {
        const { deps, calls } = fakes();
        expect(() => propose({ ...file, default: 0.1 }, deps)).toThrow('need 1');
        expect(calls.at(-1)).toBe('git worktree remove --force /t');
    });

    it('proposes from a sweep file with --from --propose without running an eval', async () => {
        const { deps, calls } = fakes();
        const code = await main(['--from', 'f.json', '--propose'], {
            proposeDeps: deps,
            readFile: () => JSON.stringify(file),
            evalRun: () => Promise.reject(new Error('must not run')),
            print: () => {},
        });
        expect(code).toBe(0);
        expect(calls).toContain('gh pr create --draft');
    });
});
