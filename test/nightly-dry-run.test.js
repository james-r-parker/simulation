// The nightly's history and trend steps end to end, with no network (docs/designs/improvement-loop.md, Phase 1).
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { main as append } from '../scripts/history-append.mjs';
import { parseHistory } from '../scripts/lib/history.mjs';
import { main as trend } from '../scripts/trend.mjs';
import { report } from './fixtures/history-report.mjs';

const FOOD = 'eval.food_energy_per_1k';
const LIFE = 'eval.fed_median_lifespan';

/** Four shas, each run as the nightly's 16- and 32-seed lanes and a 16-seed run of another policy: 12 lines. */
const RUNS = ['s0', 's1', 's2', 's3'].flatMap((sha, i) => [
    // The drift: FOOD falls 30% from s2 on, in the 16-seed lane only.
    { sha, seeds: 16, policy: 'map-elites-v6', levels: { [FOOD]: i >= 2 ? 7 : 10, [LIFE]: 50 } },
    // A one-sha blip on the newest sha only: not flagged.
    { sha, seeds: 32, policy: 'map-elites-v6', levels: { [FOOD]: 10, [LIFE]: i === 3 ? 30 : 50 } },
    { sha, seeds: 16, policy: 'baseline-v5', levels: { [FOOD]: 10, [LIFE]: 50 } },
]);

describe('nightly dry run', () => {
    it('appends 12 lines over 4 shas and flags exactly the one persistent drift', () => {
        const dir = mkdtempSync(join(tmpdir(), 'nightly-'));
        const history = join(dir, 'history.jsonl');
        RUNS.forEach(({ levels, ...over }, i) => {
            const file = join(dir, `report-${i}.json`);
            writeFileSync(file, JSON.stringify(report(levels, over)));
            expect(
                append(['--report', file, '--history', history], { print: () => {}, today: () => '2026-12-02' }),
            ).toBe(0);
        });
        expect(parseHistory(readFileSync(history, 'utf8'))).toHaveLength(12);

        /** @type {string[]} */
        const printed = [];
        const gh = () => {
            throw new Error('a dry run calls no gh');
        };
        expect(trend(['--history', history, '--dry-run'], { print: (t) => printed.push(t), gh })).toBe(0);
        expect(printed.filter((line) => line.includes('FLAG'))).toEqual([
            expect.stringMatching(new RegExp(`^  FLAG ${FOOD}: .* \\(s0\\.\\.s3\\)$`)),
        ]);
        expect(printed.filter((line) => line.startsWith('would create'))).toHaveLength(1);
        expect(printed[0]).toBe(`read ${history}: 12 lines, 3 segments`);
    });
});
