import { describe, expect, it } from 'vitest';
import {
    checkHeroSize,
    ffmpegArgs,
    HERO_LEAD_TICKS,
    HERO_MAX_BYTES,
    HERO_WIDTH,
    heroMissing,
    heroStartTick,
    pickHeroShot,
} from '../scripts/lib/screenshots-hero.mjs';

/** @param {string} kind @param {number} score @param {number} tick @returns {{tick: number, kind: string, score: number}} a shot */
const shot = (kind, score, tick) => ({ tick, kind, score });

describe('pickHeroShot', () => {
    it('takes the highest-scoring pack-kill, kill or smoke-escape, ignoring higher-scoring other kinds', () => {
        const shots = [
            shot('die-off', 99, 100),
            shot('kill', 30, 200),
            shot('pack-kill', 88, 300),
            shot('smoke-escape', 70, 400),
            shot('strain', 95, 500),
        ];
        expect(pickHeroShot(shots)).toEqual(shot('pack-kill', 88, 300));
    });

    it('takes the earlier shot on a tie', () => {
        expect(pickHeroShot([shot('kill', 50, 900), shot('smoke-escape', 50, 400)]).tick).toBe(400);
    });

    it('fails naming the kinds the director chose when none can be filmed', () => {
        expect(() => pickHeroShot([shot('strain', 60, 1), shot('die-off', 70, 2)])).toThrow(/strain, die-off/);
        expect(() => pickHeroShot([])).toThrow(/none/);
    });
});

describe('heroStartTick', () => {
    it('is 6 s of simulated time (360 ticks) before the shot, never below 0', () => {
        expect(HERO_LEAD_TICKS).toBe(360);
        expect(heroStartTick(5000)).toBe(4640);
        expect(heroStartTick(100)).toBe(0);
    });
});

describe('heroMissing', () => {
    it('is empty with the WebGPU backend and ffmpeg', () => {
        expect(heroMissing({ backend: 'webgpu', hasFfmpeg: true })).toEqual([]);
    });

    it('names a software or WebGL2 renderer', () => {
        const [message] = heroMissing({ backend: 'webgl2', hasFfmpeg: true });
        expect(message).toMatch(/WebGPU backend but the app runs on webgl2/);
        expect(message).toMatch(/--cdp/);
    });

    it('names a missing ffmpeg, and both when both are missing', () => {
        expect(heroMissing({ backend: 'webgpu', hasFfmpeg: false })).toEqual([
            expect.stringMatching(/ffmpeg on the PATH.*--no-hero/),
        ]);
        expect(heroMissing({ backend: 'unknown', hasFfmpeg: false })).toHaveLength(2);
    });
});

describe('ffmpegArgs and the size limit', () => {
    it('trims the first 6 s, scales to 960 wide and loops forever', () => {
        const args = ffmpegArgs({ input: 'in.webm', output: 'out.webp' });
        expect(args.slice(args.indexOf('-t'), args.indexOf('-t') + 2)).toEqual(['-t', '6']);
        expect(args.join(' ')).toContain(`scale=${HERO_WIDTH}:-1`);
        expect(args.slice(args.indexOf('-loop'), args.indexOf('-loop') + 2)).toEqual(['-loop', '0']);
        expect(args.at(-1)).toBe('out.webp');
    });

    it('fails an animated WebP over 3 MB', () => {
        expect(() => checkHeroSize(HERO_MAX_BYTES)).not.toThrow();
        expect(() => checkHeroSize(HERO_MAX_BYTES + 1)).toThrow(/over the 3145728 byte limit/);
    });
});
