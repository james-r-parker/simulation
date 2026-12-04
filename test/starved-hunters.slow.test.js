import { describe, expect, it } from 'vitest';
import { runStarvedHunters } from '../scripts/starved-hunters.mjs';
import { scaleTimeout } from '../scripts/lib/test-timeout.mjs';

describe('runStarvedHunters on a real world', () => {
    it(
        'runs a seed headless, is deterministic, and prints a row per starved hunter, the summary and both verdicts',
        () => {
            const argv = '--seeds 1 --ticks 1500 --burn-in 0'.split(' ');
            const lines = /** @type {string[]} */ ([]);
            const first = runStarvedHunters(argv, (l) => lines.push(l));
            const again = runStarvedHunters(argv, () => {});
            expect(again.rows).toEqual(first.rows);
            expect(lines.some((l) => l.startsWith('summary:'))).toBe(true);
            expect(lines.filter((l) => /^[AB]( |:)/.test(l))).toHaveLength(2);
            for (const row of first.rows) {
                expect(row.ticks).toBeGreaterThan(0);
                expect(row.preyShare).toBeGreaterThanOrEqual(0);
                expect(row.preyShare).toBeLessThanOrEqual(1);
            }
        },
        scaleTimeout(60000),
    );
});
