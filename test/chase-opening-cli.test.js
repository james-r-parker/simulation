import { describe, expect, it } from 'vitest';
import { parseArgs } from '../scripts/chase-opening.mjs';

describe('chase-opening parseArgs', () => {
    it('reads the shared flags and --json', () => {
        const o = parseArgs('--seeds 1,2 --ticks 100 --burn-in 5 --json out.json'.split(' '));
        expect([o.seeds, o.ticks, o.burnIn, o.json]).toEqual([[1, 2], 100, 5, 'out.json']);
        expect(parseArgs(['--seed', '3', '--ticks', '9']).json).toBeNull();
    });
    it('needs seeds and ticks, and says its own usage', () => {
        expect(() => parseArgs(['--seeds', '1'])).toThrow(/usage: chase-opening/);
    });
});
