// reads: .github/workflows
// The experiment workflow (docs/designs/improvement-loop.md, Phase 1, T4).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const text = readFileSync('.github/workflows/experiment.yml', 'utf8');

/**
 * @param {string} id a job id
 * @returns {string} the job's text, up to the next job
 */
function job(id) {
    const start = text.indexOf(`\n  ${id}:\n`);
    expect(start, `job ${id}`).toBeGreaterThan(-1);
    const rest = text.slice(start + 1);
    const next = rest.slice(1).search(/\n {2}[a-z-]+:\n/);
    return next === -1 ? rest : rest.slice(0, next + 1);
}

describe('experiment workflow', () => {
    it('runs only on the run-experiment label, one run per PR', () => {
        expect(text).toMatch(/pull_request:\n\s+types: \[labeled\]/);
        expect(job('entry')).toContain("if: ${{ github.event.label.name == 'run-experiment' }}");
        expect(text).toContain(
            'group: experiment-${{ github.event.pull_request.number }}-${{ github.event.label.name }}',
        );
    });

    it('reads the ledger entry through the script that refuses unsafe values', () => {
        expect(job('entry')).toContain('node scripts/experiment.mjs entry --base "$BASE" >> "$GITHUB_OUTPUT"');
    });

    it('evaluates the merge-base and the head on 16 seeds of 200000 ticks within 360 minutes', () => {
        const evalJob = job('eval');
        expect(evalJob).toContain('arm: [before, after]');
        expect(evalJob).toContain(
            "matrix.arm == 'before' && needs.entry.outputs.base || github.event.pull_request.head.sha",
        );
        expect(evalJob).toContain('--seeds 16 --ticks 200000 --policy "$POLICY" --workers 4');
        expect(evalJob).toContain('timeout-minutes: 360');
        expect(evalJob).toContain('node-version-file: .node-version');
    });

    it('compares on the targets and comments on the PR, even when an arm failed', () => {
        const compare = job('compare');
        expect(compare).toContain("if: ${{ always() && needs.entry.result == 'success' }}");
        expect(compare).toContain('eval:compare -- reports/before.json reports/after.json --targets "$TARGETS"');
        expect(compare).toContain('gh pr comment "$PR" --body-file body.md');
        expect(compare).toMatch(/pull-requests: write/);
    });

    it('comments on the PR when the entry check refuses', () => {
        const failed = job('entry-failed');
        expect(failed).toMatch(/needs: entry\n/);
        expect(failed).toContain('if: ${{ failure() }}');
        expect(failed).toContain('gh pr comment "$PR"');
    });

    it('passes the entry values to the shell through env only', () => {
        const runs = [...text.matchAll(/run: [|]?\n?([\s\S]*?)(?=\n {6}- |\n {2}[a-z]|$)/g)].map((m) => m[1]);
        expect(runs.length).toBeGreaterThan(4);
        for (const body of runs) {
            expect(body).not.toContain('needs.entry.outputs');
        }
    });
});
