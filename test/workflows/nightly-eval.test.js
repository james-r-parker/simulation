// reads: .github/workflows
// The nightly eval history jobs (docs/designs/improvement-loop.md, Phase 1, T3).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MIN_SEEDS } from '../../js/evo/compare.js';
import { LIVE_POLICY } from '../../js/evo/policies/index.js';

const nightly = readFileSync('.github/workflows/nightly.yml', 'utf8');

/**
 * @param {string} id a job id
 * @returns {string} the job's text, up to the next top-level job
 */
function job(id) {
    const start = nightly.indexOf(`\n  ${id}:\n`);
    expect(start, `job ${id}`).toBeGreaterThan(-1);
    const rest = nightly.slice(start + 1);
    const next = rest.slice(1).search(/\n {2}(?:#|[a-z-]+:\n)/);
    return next === -1 ? rest : rest.slice(0, next + 1);
}

describe('nightly eval jobs', () => {
    const evalJob = job('nightly-eval');

    it('evaluate main on 16 and 32 seeds, never below the compare floor', () => {
        const seeds = [...evalJob.matchAll(/seeds: (\d+)/g)].map((m) => Number(m[1]));
        expect(seeds).toEqual([16, 32]);
        expect(Math.min(...seeds)).toBeGreaterThanOrEqual(MIN_SEEDS);
        expect(evalJob).toMatch(/job: nightly-eval\n/);
        expect(evalJob).toMatch(/job: nightly-eval-wide\n/);
        expect(evalJob).toContain("&& (github.event.inputs.ref || 'main') == 'main' }}");
    });

    it('run the live policy for 200000 ticks on the pinned Node, with the measured timeouts and 4 workers', () => {
        expect(evalJob).toContain(`POLICY: ${LIVE_POLICY}`);
        expect(evalJob).toContain('--ticks 200000 --policy "$POLICY" --workers 4');
        expect(evalJob).toContain('node-version-file: .node-version');
        expect([...evalJob.matchAll(/timeout: (\d+)/g)].map((m) => Number(m[1]))).toEqual([180, 300]);
    });

    it('skip a sha already in the history (history-append --check exits 3)', () => {
        expect(evalJob).toContain('node scripts/history-append.mjs --check --sha "$sha" --policy "$POLICY"');
        expect(evalJob).toContain('if [ "$code" = 3 ]; then echo "skip=true"');
        expect(evalJob.match(/steps\.recorded\.outputs\.skip != 'true'/g)).toHaveLength(2);
    });

    it('upload the report and the eval log', () => {
        expect(evalJob).toContain('reports/${{ matrix.job }}.json');
        expect(evalJob).toContain('.sim/logs/eval-*.jsonl');
    });
});

describe('history job', () => {
    const history = job('history');

    it('runs after both evals, even when one failed or was skipped, one run at a time', () => {
        expect(history).toMatch(/needs: \[changes, nightly-eval\]\n/);
        expect(history).toContain('if: ${{ always() &&');
        expect(history).toMatch(/concurrency:\n\s+group: eval-history/);
        expect(history).toMatch(/contents: write\n\s+issues: write/);
    });

    it('appends each report to the history on eval-history and pushes it', () => {
        expect(history).toContain('ref: eval-history');
        expect(history).toContain(
            'node scripts/history-append.mjs --report "$report" --history eval-history/evals/history.jsonl',
        );
        expect(history).toContain('git push origin HEAD:eval-history');
    });

    it('creates the eval-trend label, then runs the trend check with the run link', () => {
        const label = history.indexOf('gh label create eval-trend');
        expect(label).toBeGreaterThan(-1);
        expect(
            history.indexOf('node scripts/trend.mjs --history eval-history/evals/history.jsonl --run-url'),
        ).toBeGreaterThan(label);
    });

    it('installs no dependency scripts', () => {
        expect(history).toContain('npm ci --ignore-scripts');
        expect(history).not.toMatch(/npm ci\n/);
    });
});
