import { describe, expect, it } from 'vitest';
import { runChaseOpening } from '../scripts/chase-opening.mjs';
import { scaleTimeout } from '../scripts/lib/test-timeout.mjs';

describe('runChaseOpening on a real world', () => {
    it(
        'is deterministic and prints the three verdict lines',
        () => {
            const argv = '--seeds 1 --ticks 1500 --burn-in 0'.split(' ');
            const lines = /** @type {string[]} */ ([]);
            const first = runChaseOpening(argv, (l) => lines.push(l));
            const again = runChaseOpening(argv, () => {});
            expect(Array.from(again.world.chances)).toEqual(Array.from(first.world.chances));
            expect(Array.from(again.starved.openings)).toEqual(Array.from(first.starved.openings));
            expect(first.world.chances.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
            expect(lines.filter((l) => /^A2-(energy|store|brain)( |:)/.test(l))).toHaveLength(3);
            expect(first.verdicts).toHaveLength(3);
        },
        scaleTimeout(60000),
    );
});
