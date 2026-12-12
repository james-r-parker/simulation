// The flags, the pooling and the text of the exposure report; a live run is in effect-exposure.slow.test.js.

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createExposure, readExposure } from '../js/evo/effect-exposure.js';
import {
    exposeSeed,
    formatExposure,
    main,
    poolReadings,
    runExposure,
    warnOverflow,
} from '../scripts/effect-exposure.mjs';

/**
 * @param {(read: any) => void} [edit] changes the counts
 * @returns {any} the reading of an empty reducer, edited
 */
function reading(edit = () => {}) {
    const read = structuredClone(readExposure(createExposure({ seed: 1 })));
    edit(read);
    return read;
}

const PACK = { margin: 12.34, energy: -0.5 };

describe('poolReadings', () => {
    it('adds every count over the seeds, and is valid only when each seed is', () => {
        const a = reading((r) => {
            r.calls.hunt.eligible = 2;
            r.effects.rallied.stackTicks = 5;
            r.bodyTicks = 10;
        });
        const b = reading((r) => {
            r.calls.hunt.eligible = 3;
            r.bodyTicks = 30;
        });
        const pool = poolReadings([a, b]);
        expect([pool.valid, pool.bodyTicks, pool.calls.hunt.eligible]).toEqual([true, 40, 5]);
        expect(pool.effects.rallied.stackTicks).toBe(5);
        expect(poolReadings([a, { ...b, valid: false }]).valid).toBe(false);
    });
});

describe('formatExposure', () => {
    it('gives no verdict when no episode resolved, and no share of nothing', () => {
        const text = formatExposure(poolReadings([reading()]), PACK).join('\n');
        expect(text).toContain('with or without one: - (no verdict: none resolved)');
        expect(text).toContain('rallied less lone margin 12.3 px, extra chase energy -0.5');
        expect(text).toContain('weak link: call availability');
        expect(text).not.toContain('INVALID');
        expect(text).not.toContain('not judged');
    });

    it('prints the share of resolved episodes, unjudged calls and an invalid reading', () => {
        const pool = poolReadings([
            reading((r) => {
                r.valid = false;
                r.episodes.gained = 1;
                r.episodes.noGain = 3;
                r.calls.hunt.off = 2;
            }),
        ]);
        const text = formatExposure(pool, PACK).join('\n');
        expect(text).toContain('with or without one: 0.2500');
        expect(text).not.toContain('no verdict');
        expect(text).toContain('not judged 2 (call effects off)');
        expect(text).toContain('INVALID');
    });
});

describe('runExposure', () => {
    it('refuses a run that ends before its first counted tick, and bad flags', async () => {
        await expect(runExposure('--seeds 1 --ticks 100'.split(' '), () => {})).rejects.toThrow(
            '--ticks 100 ends before --burn-in 10000',
        );
        await expect(runExposure(['--seeds', '1'], () => {})).rejects.toThrow('usage: effect-exposure');
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(await main(['--nope'])).toBe(1);
        expect(error).toHaveBeenCalledOnce();
        error.mockRestore();
    });

    it('counts a short run, which is the same each time', () => {
        const task = { seed: 1, ticks: 3, burnIn: 0, configOverrides: {} };
        const read = exposeSeed(task);
        expect(read.bodyTicks).toBeGreaterThan(0);
        expect(exposeSeed(task)).toEqual(read);
    });

    it('prints the summed report and writes it as JSON only when asked', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'effect-exposure-'));
        const out = join(dir, 'report.json');
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            const argv = '--seeds 1,2 --ticks 3 --burn-in 0'.split(' ');
            expect(await main([...argv, '--json', out])).toBe(0);
            expect(log.mock.calls[0]).toEqual(['effect exposure: seeds 1, 2, ticks 0 to 3']);
            const written = JSON.parse(readFileSync(out, 'utf8'));
            expect(written).toMatchObject({ ticks: 3, burnIn: 0, weakLink: 'call availability' });
            expect(written.seeds.map((/** @type {any} */ s) => s.seed)).toEqual([1, 2]);
            expect(await runExposure(argv, () => {})).toEqual(written);
        } finally {
            log.mockRestore();
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('says an overflow on stderr as one JSON line', () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        warnOverflow({ event: 'effects.overflow', seed: 1, tick: 2, capacity: 3 });
        expect(error.mock.calls).toEqual([['{"event":"effects.overflow","seed":1,"tick":2,"capacity":3}']]);
        error.mockRestore();
    });
});
