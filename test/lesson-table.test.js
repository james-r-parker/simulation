import { describe, expect, it } from 'vitest';
import { formatLessonTable, parseLearnTable } from '../scripts/lib/lesson-table.mjs';

const LEARN = [
    'lesson          reached (best)  mean  populations at 0.9  median generations to reach',
    'food-ahead      1.00            0.97  8 of 8              12',
    'prey-ahead      0.50            0.31  0 of 8              -',
].join('\n');

describe('parseLearnTable', () => {
    it('reads each lesson row of the probe table', () => {
        const bars = parseLearnTable(LEARN);
        expect(bars['food-ahead']).toEqual({ best: 1, hit: 8, populations: 8, medianGenerations: 12 });
        expect(bars['prey-ahead']).toEqual({ best: 0.5, hit: 0, populations: 8, medianGenerations: null });
    });

    it('skips a line that is not a row', () => {
        expect(parseLearnTable(`${LEARN}\n\nnote`)).toHaveProperty('food-ahead');
    });
});

describe('formatLessonTable', () => {
    it('prints the four bars, with a dash where a bar is missing', () => {
        const text = formatLessonTable([
            {
                lesson: 'prey-ahead',
                oracle: { wins: 8, trials: 10 },
                reader: { wins: 5, trials: 10 },
                random: { wins: 4, trials: 40 },
                learn: { best: 0.5, hit: 0, populations: 8, medianGenerations: null },
                champion: null,
            },
        ]);
        const [head, row] = text.split('\n');
        expect(head).toContain('oracle');
        expect(row).toMatch(/^prey-ahead\s+0\.80 \[0\.49\]\s+0\.50 \[0\.24\]\s+0\.10 /);
        expect(row).toContain('0.50, 0 of 8 (never)');
        expect(row.trimEnd().endsWith('-')).toBe(true);
    });
});
