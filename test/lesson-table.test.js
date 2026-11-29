import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { main } from '../scripts/lesson-table.mjs';
import { formatLessonTable, parseLearnTable } from '../scripts/lib/lesson-table.mjs';
import { scaleTimeout } from '../scripts/lib/test-timeout.mjs';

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
                instinct: { wins: 20, trials: 40 },
                learn: { best: 0.5, hit: 0, populations: 8, medianGenerations: null },
                champion: null,
            },
        ]);
        const [head, row] = text.split('\n');
        expect(head).toContain('oracle');
        expect(head).toContain('instinct');
        expect(row).toMatch(/^prey-ahead\s+0\.80 \[0\.49\]\s+0\.50 \[0\.24\]\s+0\.10 \[[0-9.]+\]\s+0\.50 /);
        expect(row).toContain('0.50, 0 of 8 (never)');
        expect(row.trimEnd().endsWith('-')).toBe(true);
    });
});

describe('formatLessonTable: a lesson with no oracle and no learn bar', () => {
    it('prints dashes for the missing bars and the champion share and the reach generation when present', () => {
        const [, none, full] = formatLessonTable([
            {
                lesson: 'a',
                oracle: null,
                reader: { wins: 1, trials: 2 },
                random: { wins: 0, trials: 4 },
                instinct: { wins: 1, trials: 4 },
                learn: null,
                champion: 0.25,
            },
            {
                lesson: 'b',
                oracle: { wins: 2, trials: 2 },
                reader: { wins: 2, trials: 2 },
                random: { wins: 0, trials: 4 },
                instinct: { wins: 1, trials: 4 },
                learn: { best: 1, hit: 8, populations: 8, medianGenerations: 3 },
                champion: null,
            },
        ]).split('\n');
        expect(none).toMatch(/^a\s+-\s+0\.50/);
        expect(none.trimEnd().endsWith('0.25')).toBe(true);
        expect(full).toContain('1.00, 8 of 8 (gen 3)');
    });
});

describe('lesson-table CLI', () => {
    it(
        'plays every drill and joins the learn table and the best champion share',
        async () => {
            const dir = mkdtempSync(join(tmpdir(), 'lesson-table-'));
            try {
                const learn = join(dir, 'learn.txt');
                const champions = join(dir, 'drill.json');
                const out = join(dir, 'table.txt');
                writeFileSync(learn, LEARN);
                writeFileSync(
                    champions,
                    JSON.stringify({
                        rows: [
                            { cells: { 'food-ahead': { winShare: 0.25 }, 'prey-ahead': null } },
                            { cells: { 'food-ahead': { winShare: 0.75 } } },
                            {},
                        ],
                    }),
                );
                /** @type {string[]} */
                const printed = [];
                const code = await main(
                    ['--trials', '1', '--seed', '2', '--learn', learn, '--champions-json', champions, '--out', out],
                    { print: (text) => printed.push(text) },
                );
                expect(code).toBe(0);
                const text = readFileSync(out, 'utf8');
                const food = text.split('\n').find((line) => line.startsWith('food-ahead')) ?? '';
                expect(food).toContain('1.00, 8 of 8 (gen 12)');
                expect(food.trimEnd().endsWith('0.75')).toBe(true);
                expect(text).toContain('(1 trials per cell, seed 2;');
            } finally {
                rmSync(dir, { recursive: true, force: true });
            }
        },
        scaleTimeout(30_000),
    );

    it(
        'runs without a learn table or champions and refuses a bad flag',
        async () => {
            /** @type {string[]} */
            const printed = [];
            expect(await main(['--trials', '1'], { print: (text) => printed.push(text) })).toBe(0);
            expect(printed.join('\n')).toContain('lesson');
            expect(await main(['--trials', '0'], { print: () => {} })).not.toBe(0);
        },
        scaleTimeout(30_000),
    );
});
