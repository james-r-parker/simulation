// check.sh --ci writes TestResults/gates.json (docs/designs/improvement-loop.md, Phase 3): each gate's status and seconds.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { scaleTimeout } from '../scripts/lib/test-timeout.mjs';

const ENV = {
    ...Object.fromEntries(
        Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_') && key !== 'TEST_SCOPE'),
    ),
    CHECK_CPU_LOCK: 'off',
    CHECK_COVERAGE_DIR: '',
    TEST_SEED: '7',
};

let dir = '';
beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'check-gates-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/**
 * @param {number} status exit status of the stand-in vitest
 * @param {string[]} args check.sh arguments
 * @returns {{status: number | null, gates: {gate: string, status: string, seconds: number}[] | null}} the outcome
 */
function run(status, args) {
    const fake = join(dir, 'vitest');
    writeFileSync(fake, `#!/usr/bin/env bash\nexit ${status}\n`, { mode: 0o755 });
    const gatesFile = join(dir, 'TestResults', 'gates.json');
    const r = spawnSync('scripts/check.sh', args, {
        encoding: 'utf8',
        env: { ...ENV, CHECK_LOG_DIR: join(dir, 'logs'), CHECK_GATES_FILE: gatesFile, VITEST_BIN: fake },
    });
    const gates = existsSync(gatesFile) ? JSON.parse(readFileSync(gatesFile, 'utf8')).gates : null;
    return { status: r.status, gates };
}

describe('check.sh --ci gates.json', { timeout: scaleTimeout(30_000) }, () => {
    it('records passed, skipped and failed gates with their seconds', () => {
        const pass = run(0, ['--ci', '--only=test,ratchet']);
        expect(pass.status).toBe(0);
        expect(pass.gates?.map((g) => [g.gate, g.status])).toEqual([
            ['test', 'passed'],
            ['ratchet', 'skipped'],
        ]);
        for (const g of pass.gates ?? []) {
            expect(g.seconds).toBeGreaterThanOrEqual(0);
        }
        const fail = run(1, ['--ci', '--only=test']);
        expect(fail.status).toBe(1);
        expect(fail.gates?.map((g) => [g.gate, g.status])).toEqual([['test', 'failed']]);
    });

    it('writes nothing without --ci', () => {
        expect(run(0, ['--only=test']).gates).toBeNull();
    });
});
