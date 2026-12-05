import { describe, expect, it } from 'vitest';
import { runChaseLosers } from '../scripts/chase-losers.mjs';
import { scaleTimeout } from '../scripts/lib/test-timeout.mjs';

describe('runChaseLosers on a real world', () => {
    it(
        'is deterministic and prints the verdict lines the bite-kick check, the bite-cost split check and the A6 lines',
        () => {
            const argv = '--seeds 1 --ticks 4000 --burn-in 0'.split(' ');
            const lines = /** @type {string[]} */ ([]);
            const first = runChaseLosers(argv, (l) => lines.push(l));
            const again = runChaseLosers(argv, () => {});
            expect(Array.from(again.lived.chases)).toEqual(Array.from(first.lived.chases));
            expect(Array.from(again.starved.caught)).toEqual(Array.from(first.starved.caught));
            expect(lines.filter((l) => /^A3-(catch|exposure)( |:)/.test(l))).toHaveLength(2);
            expect(first.verdicts).toHaveLength(2);
            expect(lines.filter((l) => /^A5-(small|target|parent)( |:)/.test(l))).toHaveLength(3);
            expect(lines.filter((l) => /^\s*bite-kick reconstruction check:/.test(l))).toHaveLength(2);
            expect(lines.filter((l) => /^A6-(miss|hold|explains)( |:)/.test(l))).toHaveLength(3);
            expect(lines.filter((l) => /^\s*bite-cost split check: ok:/.test(l))).toHaveLength(2);
            expect(again.kicks.check).toEqual(first.kicks.check);
            expect(Array.from(again.kicks.starved.sums)).toEqual(Array.from(first.kicks.starved.sums));
            const { matched, mismatched } = first.kicks.check;
            expect(matched + mismatched).toBeGreaterThan(0);
            expect(matched).toBeGreaterThanOrEqual(0.9 * (matched + mismatched));
        },
        scaleTimeout(60000),
    );
});
