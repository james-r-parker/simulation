// reads: evals/decisions/E296-last-seen/control.json, evals/decisions/E296-last-seen/lastseen.json, evals/decisions/E299-last-threat/control.json, evals/decisions/E299-last-threat/lastthreat.json
// The presence guard on the two committed reports pairs that found it (E300): R7 (E299) leaves the world hunterless for
// much of the run while the last-tick alive guard reads no harm; R6 (E296) does not.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { presenceGuard } from '../../js/evo/keep-rule-presence.js';
import { keepRule } from '../../js/evo/keep-rule.js';

const read = (/** @type {string} */ path) =>
    JSON.parse(readFileSync(new URL(`../../evals/decisions/${path}`, import.meta.url), 'utf8'));

describe('the presence guard on committed reports', () => {
    it('reads E299 (the prey last-seen-threat unit) worse where the alive guard reads no harm', () => {
        const before = read('E299-last-threat/control.json');
        const after = read('E299-last-threat/lastthreat.json');
        expect(presenceGuard(before, after)).toMatchObject({ verdict: 'worse', harmed: 46, recovered: 13 });
        const result = keepRule(before, after);
        expect(result.guards.find((g) => g.name === 'alive')?.verdict).toBe('no-harm');
        expect(result.worse).toBe(true);
    });

    it('reads E296 (the hunter last-seen-prey unit) no harm', () => {
        const guard = presenceGuard(read('E296-last-seen/control.json'), read('E296-last-seen/lastseen.json'));
        expect(guard).toMatchObject({ verdict: 'no-harm', harmed: 27, recovered: 25 });
    });
});
