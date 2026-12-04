import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { runAudit } from '../scripts/features-audit.mjs';
import {
    VERDICT,
    auditFeatures,
    auditFlag,
    decisionRow,
    formatAudit,
    isOn,
    isProposed,
} from '../scripts/lib/features-audit.mjs';

const PLAN_BUILT = [
    '# Plan',
    '',
    '**Status:** In progress - Phase 1 built',
    '',
    '## Decisions',
    '',
    '| Decision | Why |',
    '| --- | --- |',
    '| `alpha` stays off until the screen reads | the screen is not run, so the switch is off |',
    '| `beta` is validated as a boolean | a range check |',
    '',
    '## Other',
    '',
    '| `gamma` is off | outside the Decisions table |',
].join('\n');
const PLAN_PROPOSED = '# Plan\n\n**Status:** Proposed\n';
const PLANS = /** @type {Record<string, string>} */ ({ 'built.md': PLAN_BUILT, 'proposed.md': PLAN_PROPOSED });
const planText = (/** @type {string} */ plan) => PLANS[plan];
const entry = (/** @type {Record<string, any>} */ over) => ({
    key: 'alpha',
    plan: 'built.md',
    task: 'T9',
    reason: 'kept',
    ...over,
});
const audit = (/** @type {Record<string, any>} */ over, /** @type {Record<string, unknown>} */ defaults) =>
    auditFlag(entry(over), { defaults, planText });

describe('isOn', () => {
    it('reads true, a number above 0 and a word that is not an off word as on', () => {
        expect([true, 1, 0.5, 'rank'].map(isOn)).toEqual([true, true, true, true]);
        expect([false, 0, 'off', 'none', undefined, null].map(isOn)).toEqual([
            false,
            false,
            false,
            false,
            false,
            false,
        ]);
    });
});

describe('isProposed and decisionRow', () => {
    it('tells a proposed plan from a built one', () => {
        expect(isProposed(PLAN_PROPOSED)).toBe(true);
        expect(isProposed(PLAN_BUILT)).toBe(false);
        expect(isProposed('# no status')).toBe(false);
    });

    it('finds the Decisions row that names the key and says it is off, and no other', () => {
        expect(decisionRow(PLAN_BUILT, 'alpha')).toContain('stays off');
        expect(decisionRow(PLAN_BUILT, 'beta')).toBeNull();
        expect(decisionRow(PLAN_BUILT, 'gamma')).toBeNull();
        expect(decisionRow('# no decisions', 'alpha')).toBeNull();
    });

    it('reads a Decisions section that runs to the end of the file', () => {
        expect(decisionRow('## Decisions\n\n| `alpha` is off |', 'alpha')).toContain('alpha');
    });
});

describe('auditFlag', () => {
    it('is on when the default is on', () => {
        expect(audit({}, { alpha: true })).toMatchObject({ key: 'alpha', verdict: VERDICT.ON });
    });

    it('is off with a Decisions reason when the default is off, the plan says why and the ledger names a deleting task', () => {
        expect(audit({}, { alpha: false })).toMatchObject({ verdict: VERDICT.OFF_WITH_REASON });
    });

    it('fails when the default is off and no Decisions row says why', () => {
        const row = audit({ key: 'beta' }, { beta: 0 });
        expect(row.verdict).toBe(VERDICT.FAIL);
        expect(row.detail).toContain('no Decisions row');
    });

    it('fails when the plan has a reason but the ledger names no deleting task', () => {
        const row = audit({ task: null }, { alpha: false });
        expect(row.verdict).toBe(VERDICT.FAIL);
        expect(row.detail).toContain('no deleting task');
    });

    it('fails when the plan file is not there', () => {
        expect(audit({ plan: 'missing.md' }, { alpha: true })).toMatchObject({ verdict: VERDICT.FAIL });
    });

    it('skips a permanent switch and a flag of a plan that is only proposed, and says why', () => {
        const permanent = audit({ plan: null, task: null }, { alpha: false });
        expect(permanent).toMatchObject({ verdict: VERDICT.SKIPPED });
        expect(permanent.detail).toContain('permanent');
        expect(audit({ plan: 'proposed.md' }, { alpha: false }).detail).toContain('not built');
        expect(audit({ plan: null, task: null }, {}).detail).toContain('per specialisation');
    });
});

describe('auditFeatures and formatAudit', () => {
    const ledger = [
        entry({}),
        entry({ key: 'beta' }),
        entry({ key: 'delta' }),
        entry({ key: 'eps', plan: null, task: null }),
    ];
    const result = auditFeatures(ledger, { defaults: { alpha: true, beta: 0, delta: false }, planText });

    it('counts the FAILs', () => {
        expect(result.rows.map((r) => r.verdict)).toEqual([VERDICT.ON, VERDICT.FAIL, VERDICT.FAIL, VERDICT.SKIPPED]);
        expect(result.failed).toBe(2);
    });

    it('prints a line per flag and the totals', () => {
        const lines = formatAudit(result.rows);
        expect(lines).toHaveLength(5);
        expect(lines[0]).toMatch(/^alpha\s+on\s/);
        expect(lines[4]).toBe('1 on, 0 off with a reason, 2 FAIL, 1 skipped');
    });
});

describe('runAudit', () => {
    const root = mkdtempSync(join(tmpdir(), 'features-audit-'));
    afterAll(() => rmSync(root, { recursive: true, force: true }));

    it('reads the ledger and the plans it names and reports the FAILs', () => {
        mkdirSync(join(root, 'docs'), { recursive: true });
        writeFileSync(join(root, 'docs', 'p.md'), PLAN_BUILT);
        const ledger = join(root, 'ledger.json');
        writeFileSync(
            ledger,
            JSON.stringify([{ key: 'sprintStoreEnabled', plan: 'docs/p.md', task: 'T1', reason: 'x' }]),
        );
        const { lines, failed } = runAudit(ledger, pathToFileURL(`${root}/`));
        expect(failed).toBe(0);
        expect(lines[0]).toMatch(/^sprintStoreEnabled\s+on\s/);
    });

    it('fails a flag whose plan file is not there', () => {
        const ledger = join(root, 'gone.json');
        writeFileSync(ledger, JSON.stringify([{ key: 'alpha', plan: 'docs/none.md', task: 'T1', reason: 'x' }]));
        const { lines, failed } = runAudit(ledger, pathToFileURL(`${root}/`));
        expect(failed).toBe(1);
        expect(lines[0]).toContain('is not there');
    });

    it('runs on the real ledger, in which the sprint store is on', () => {
        const { lines } = runAudit();
        expect(lines.some((l) => /^sprintStoreEnabled\s+on\s/.test(l))).toBe(true);
    });

    it('exits 1 on a FAIL and 0 without one, printing the report', () => {
        const run = (/** @type {string} */ file) =>
            spawnSync(process.execPath, ['scripts/features-audit.mjs', file], { encoding: 'utf8' });
        mkdirSync(join(root, 'docs'), { recursive: true });
        writeFileSync(join(root, 'docs', 'p.md'), PLAN_BUILT);
        const failing = join(root, 'fail.json');
        writeFileSync(
            failing,
            JSON.stringify([{ key: 'checkInvariants', plan: 'missing/plan.md', task: 'T1', reason: 'x' }]),
        );
        const passing = join(root, 'pass.json');
        writeFileSync(passing, JSON.stringify([{ key: 'sprintStoreEnabled', plan: null, task: null, reason: 'x' }]));
        const bad = run(failing);
        expect(bad.status).toBe(1);
        expect(bad.stdout).toContain('checkInvariants');
        expect(bad.stdout).toContain('1 FAIL');
        expect(run(passing).status).toBe(0);
    });
});
