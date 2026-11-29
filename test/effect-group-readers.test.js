import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EFFECTS } from '../js/sim/effect-list.js';
import { GROUP } from '../js/sim/effect-group.js';
import { EFFECTS_PER_PART, effectsOfGroup, main, renderGroupReaders } from '../scripts/effect-group-readers.mjs';

describe('renderGroupReaders', () => {
    it('matches the committed js/sim/effect-group-readers.js, so the readers and the effect list cannot differ', () => {
        const committed = readFileSync(new URL('../js/sim/effect-group-readers.js', import.meta.url), 'utf8');
        expect(committed).toBe(renderGroupReaders());
        expect(main(['--check'])).toBe(0);
    });

    it('reads every effect a rule of the group names, once, each behind its flag', () => {
        const source = renderGroupReaders();
        for (const code of Object.values(GROUP)) {
            for (const e of effectsOfGroup(EFFECTS, code)) {
                expect(source).toContain(`on[${e}] !== 0`);
                expect(source).toContain(`levels[${e}] = `);
            }
        }
        expect(effectsOfGroup(EFFECTS, GROUP.HEAT).map((e) => EFFECTS[e].name)).toEqual([
            'panicked',
            'rallied',
            'huddled',
        ]);
        expect(source.match(/if \(on\[/g)?.length).toBeGreaterThan(EFFECTS_PER_PART);
    });

    it('changes with the list: a renamed or reordered effect renders another module', () => {
        const swapped = [EFFECTS[1], EFFECTS[0], ...EFFECTS.slice(2)];
        expect(renderGroupReaders(swapped)).not.toBe(renderGroupReaders());
    });
});
