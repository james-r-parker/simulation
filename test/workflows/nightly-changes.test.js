// reads: .github/workflows
// The nightly's `changes` gate: a scheduled night runs only what has something new to read (user, 2026-12-02).
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const nightly = readFileSync('.github/workflows/nightly.yml', 'utf8');

/**
 * @param {string} id a job id
 * @returns {string} the job's text, up to the next top-level job or comment
 */
function job(id) {
    const start = nightly.indexOf(`\n  ${id}:\n`);
    expect(start, `job ${id}`).toBeGreaterThan(-1);
    const rest = nightly.slice(start + 1);
    const next = rest.slice(1).search(/\n {2}(?:#|[a-z-]+:\n)/);
    return next === -1 ? rest : rest.slice(0, next + 1);
}

/** @returns {string} the gate step's shell script, de-indented */
function gateScript() {
    const body = job('changes').split('run: |\n')[1];
    return body
        .split('\n')
        .filter((line) => line.startsWith('          ') || line === '')
        .map((line) => line.slice(10))
        .join('\n');
}

/** @type {string[]} */
const dirs = [];
afterEach(() => {
    for (const dir of dirs.splice(0)) {
        rmSync(dir, { recursive: true, force: true });
    }
});

/**
 * Runs the gate with a fake `gh` that prints what its `--jq` filter would.
 * @param {{event: string, sha?: string, last?: string, checkRuns?: number}} world
 * @returns {Record<string, string>} the step's outputs
 */
function gate({ event, sha = 'bbbb', last = '', checkRuns = 0 }) {
    const dir = mkdtempSync(join(tmpdir(), 'nightly-changes-'));
    dirs.push(dir);
    const gh = join(dir, 'gh');
    writeFileSync(
        gh,
        `#!/bin/sh\ncase "$*" in *nightly.yml*) printf '%s' "$LAST";; *check.yml*) echo "$RUNS";; esac\n`,
    );
    chmodSync(gh, 0o755);
    const output = join(dir, 'out');
    writeFileSync(output, '');
    execFileSync('bash', ['-e', '-c', gateScript()], {
        env: {
            PATH: `${dir}:${process.env.PATH}`,
            EVENT: event,
            SHA: sha,
            LAST: last,
            RUNS: String(checkRuns),
            GITHUB_OUTPUT: output,
        },
        stdio: 'pipe',
    });
    return Object.fromEntries(
        readFileSync(output, 'utf8')
            .trim()
            .split('\n')
            .map((line) => line.split('=')),
    );
}

describe('nightly changes gate', () => {
    it('runs everything on a manual dispatch', () => {
        expect(gate({ event: 'workflow_dispatch', last: 'bbbb 2026-12-01T03:00:00Z' })).toEqual({
            main: 'true',
            checks: 'true',
        });
    });

    it('runs everything on the first scheduled night', () => {
        expect(gate({ event: 'schedule' })).toEqual({ main: 'true', checks: 'true' });
    });

    it('skips tier 3 and the evals when main has not moved', () => {
        expect(gate({ event: 'schedule', last: 'bbbb 2026-12-01T03:00:00Z', checkRuns: 1 })).toEqual({
            main: 'false',
            checks: 'true',
        });
    });

    it('runs them when main moved, and skips smoke-flakes when no check ran', () => {
        expect(gate({ event: 'schedule', last: 'aaaa 2026-12-01T03:00:00Z' })).toEqual({
            main: 'true',
            checks: 'false',
        });
    });

    it('gates every job on it', () => {
        for (const id of ['nightly', 'nightly-eval', 'history']) {
            expect(job(id)).toContain("needs.changes.outputs.main == 'true'");
        }
        expect(job('smoke-flakes')).toContain("needs.changes.outputs.checks == 'true'");
        expect(job('changes')).toContain('select(.conclusion != "cancelled")');
    });
});
