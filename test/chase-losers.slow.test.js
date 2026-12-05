import { describe, expect, it } from 'vitest';
import { runChaseLosers } from '../scripts/chase-losers.mjs';
import { scaleTimeout } from '../scripts/lib/test-timeout.mjs';

describe('runChaseLosers on a real world', () => {
    it(
        'is deterministic and prints both verdict lines',
        () => {
            const argv = '--seeds 1 --ticks 1500 --burn-in 0'.split(' ');
            const lines = /** @type {string[]} */ ([]);
            const first = runChaseLosers(argv, (l) => lines.push(l));
            const again = runChaseLosers(argv, () => {});
            expect(Array.from(again.lived.chases)).toEqual(Array.from(first.lived.chases));
            expect(Array.from(again.starved.caught)).toEqual(Array.from(first.starved.caught));
            expect(lines.filter((l) => /^A3-(catch|exposure)( |:)/.test(l))).toHaveLength(2);
            expect(first.verdicts).toHaveLength(2);
        },
        scaleTimeout(60000),
    );
});
