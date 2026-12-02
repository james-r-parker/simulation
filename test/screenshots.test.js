import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseArgs } from '../scripts/screenshots.mjs';
import { requireHeroMachine } from '../scripts/lib/screenshots-hero-run.mjs';
import {
    checkSizes,
    MAX_IMAGE_BYTES,
    parseWithHero,
    reportLine,
    runUntil,
    STEP_WINDOW,
    stepPlan,
    VIEWPORT,
    VIEWS,
} from '../scripts/lib/screenshots-plan.mjs';

describe('parseArgs', () => {
    it('defaults to seed 7, tick 20000, docs/images, no CDP, with the hero', () => {
        expect(parseArgs([])).toEqual({
            seed: 7,
            heroSeed: 3,
            tick: 20000,
            out: 'docs/images',
            cdp: '',
            hero: true,
            headed: false,
        });
    });

    it('reads --cdp=<url> and --cdp <url>, --no-hero, --headed, --seed, --tick and --out', () => {
        const equals = parseArgs(['--cdp=http://127.0.0.1:9222', '--no-hero', '--headed']);
        expect(equals).toMatchObject({ cdp: 'http://127.0.0.1:9222', hero: false, headed: true });
        const spaced = parseArgs([
            '--cdp',
            'http://h:1',
            '--seed',
            '4',
            '--hero-seed',
            '9',
            '--tick',
            '500',
            '--out',
            'x',
        ]);
        expect(spaced).toMatchObject({ cdp: 'http://h:1', seed: 4, heroSeed: 9, tick: 500, out: 'x', hero: true });
        expect(parseWithHero(['--no-hero']).hero).toBe(false);
    });

    it('rejects an unknown flag and a bad number', () => {
        expect(() => parseArgs(['--quality=0'])).toThrow(/unknown argument: --quality/);
        expect(() => parseArgs(['--tick=0'])).toThrow(/--tick must be an integer >= 1/);
        expect(() => parseArgs(['--seed', 'x'])).toThrow(/--seed must be an integer/);
    });
});

describe('the views', () => {
    it('is 1920 by 1080, and names the four images with the drawer keys the app binds', () => {
        expect(VIEWPORT).toEqual({ width: 1920, height: 1080 });
        expect(VIEWS.map((v) => [v.file, v.key])).toEqual([
            ['overview.webp', null],
            ['charts.webp', 'c'],
            ['inspector.webp', 'i'],
            ['insights.webp', 'd'],
        ]);
    });
});

describe('stepPlan', () => {
    it('steps ten at a time, then one at a time, to the exact target', () => {
        expect(stepPlan(19863, 20000)).toEqual({ tens: 13, ones: 7 });
        expect(stepPlan(19990, 20000)).toEqual({ tens: 1, ones: 0 });
        expect(stepPlan(20000, 20000)).toEqual({ tens: 0, ones: 0 });
    });

    it('always lands on the target for any gap inside the run window', () => {
        for (let gap = 0; gap <= STEP_WINDOW; gap++) {
            const { tens, ones } = stepPlan(1000, 1000 + gap);
            expect(tens * 10 + ones).toBe(gap);
            expect(ones).toBeLessThan(10);
        }
    });

    it('refuses a world already past the target', () => {
        expect(() => stepPlan(20001, 20000)).toThrow(/past the target 20000/);
    });

    it('runs until 200 ticks before the target, never below zero', () => {
        expect(runUntil(20000)).toBe(20000 - STEP_WINDOW);
        expect(runUntil(50)).toBe(0);
    });
});

describe('the size limit', () => {
    it('passes images at 400 KB or under', () => {
        expect(() => checkSizes([{ file: 'a.webp', bytes: MAX_IMAGE_BYTES }])).not.toThrow();
        expect(MAX_IMAGE_BYTES).toBe(400 * 1024);
    });

    it('names every file over it', () => {
        const files = [
            { file: 'a.webp', bytes: MAX_IMAGE_BYTES + 1 },
            { file: 'b.webp', bytes: 10 },
            { file: 'c.webp', bytes: MAX_IMAGE_BYTES + 5 },
        ];
        expect(() => checkSizes(files)).toThrow(/a\.webp.*c\.webp/);
        expect(() => checkSizes(files)).not.toThrow(/b\.webp/);
    });

    it('reports each file with its size and tick', () => {
        expect(reportLine({ file: 'docs/images/a.webp', bytes: 2048, tick: 20000 })).toBe(
            'docs/images/a.webp 2.0 KB tick 20000',
        );
    });
});

describe('the hero machine check', () => {
    afterEach(() => vi.unstubAllEnvs());

    it('exits with a message naming a software renderer and a missing ffmpeg', () => {
        vi.stubEnv('PATH', '');
        expect(() => requireHeroMachine('webgl2')).toThrow(/WebGPU backend.*webgl2[^]*ffmpeg on the PATH/);
    });

    it('names only ffmpeg when the backend is WebGPU', () => {
        vi.stubEnv('PATH', '');
        expect(() => requireHeroMachine('webgpu')).toThrow(/^the hero needs ffmpeg on the PATH/);
    });
});
