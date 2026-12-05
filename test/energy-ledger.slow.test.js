import { describe, expect, it } from 'vitest';
import { runChaseLosers } from '../scripts/chase-losers.mjs';
import { scaleTimeout } from '../scripts/lib/test-timeout.mjs';

describe('the energy ledger on a real world', () => {
    it(
        'is deterministic and prints the three A4 lines',
        () => {
            const argv = '--seeds 1 --ticks 1500 --burn-in 0'.split(' ');
            const lines = /** @type {string[]} */ ([]);
            const first = runChaseLosers(argv, (l) => lines.push(l));
            const again = /** @type {string[]} */ ([]);
            runChaseLosers(argv, (l) => again.push(l));
            expect(lines.filter((l) => /^A4-(income|burn|start)( |:)/.test(l))).toHaveLength(3);
            expect(first.ledgerVerdicts).toHaveLength(3);
            expect(again.filter((l) => l.includes('ledger') || l.includes('birth energy'))).toEqual(
                lines.filter((l) => l.includes('ledger') || l.includes('birth energy')),
            );
        },
        scaleTimeout(60000),
    );
});
