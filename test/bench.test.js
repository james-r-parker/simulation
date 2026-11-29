import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { compareStep, main } from '../scripts/bench-check.mjs';
import { createConfig } from '../js/sim/config.js';
import { DEFAULTS } from '../js/sim/config-defaults.js';
import { cloneWithNoisePolicy } from '../js/sim/birth-policy.js';
import { createWorld } from '../js/sim/spawn.js';
import { step } from '../js/sim/step.js';
import {
    TRACKED_VARIANTS,
    benchConfig,
    formatLines,
    formatMetrics,
    loadOverrides,
    median,
    parseArgs,
    recordMetrics,
} from '../scripts/bench.mjs';

describe('parseArgs', () => {
    it('defaults to the three sizes, text output', () => {
        expect(parseArgs([])).toEqual({ sizes: [100, 250, 500], json: false });
    });

    it('reads --sizes and --json', () => {
        expect(parseArgs(['--json', '--sizes=500'])).toEqual({ sizes: [500], json: true });
    });

    it('reads --policy as a separate or joined value', () => {
        expect(parseArgs(['--policy', 'map-elites-v6'])).toMatchObject({ policy: 'map-elites-v6' });
        expect(parseArgs(['--policy=map-elites-v6']).policy).toBe('map-elites-v6');
    });

    it('rejects an unknown or missing policy with the known names and usage', () => {
        expect(() => parseArgs(['--policy', 'nope'])).toThrow(/Unknown policy "nope"; known: .*\nusage: bench/);
        expect(() => parseArgs(['--policy'])).toThrow('--policy needs');
    });

    it('rejects a bad size and an unknown flag', () => {
        expect(() => parseArgs(['--sizes=10,abc'])).toThrow('--sizes');
        expect(() => parseArgs(['--fast'])).toThrow('unknown argument');
    });
});

describe('--config', () => {
    it('parses both spellings and rejects a missing path', () => {
        expect(parseArgs(['--config', 'a.json']).config).toBe('a.json');
        expect(parseArgs(['--config=b.json']).config).toBe('b.json');
        expect(() => parseArgs(['--config'])).toThrow('--config needs');
    });

    it('loads overrides from a JSON object and puts them under the bench config', () => {
        const dir = mkdtempSync(join(tmpdir(), 'bench-config-'));
        const file = join(dir, 'o.json');
        writeFileSync(file, '{"coldStackRate": 0}');
        expect(loadOverrides(undefined)).toEqual({});
        expect(loadOverrides(file)).toEqual({ coldStackRate: 0 });
        expect(benchConfig(8, loadOverrides(file)).coldStackRate).toBe(0);
        writeFileSync(file, '[1]');
        expect(() => loadOverrides(file)).toThrow('must hold a JSON object');
    });

    it('the shipped neutral file zeroes every social number the adopted defaults turn on', () => {
        const config = benchConfig(8, loadOverrides('bench/configs/neutral-effects.json'));
        for (const key of [
            'coldStackRate',
            'rallyThrust',
            'rallyBurn',
            'staggerThrust',
            'huddleWarmth',
            'woundThrust',
        ]) {
            expect(config[key]).toBe(0);
        }
        expect(config.hoarseFactor).toBe(1);
    });
});

describe('median', () => {
    it('takes the middle of an odd count and the mean of an even count', () => {
        expect(median([3, 1, 2])).toBe(2);
        expect(median([4, 1, 3, 2])).toBe(2.5);
    });

    it('rejects an empty list', () => {
        expect(() => median([])).toThrow('at least one');
    });
});

describe('formatting', () => {
    it('names the step and each phase with its size', () => {
        const metrics = formatMetrics(500, 1.23456, { brain: 0.5 });
        expect(metrics).toEqual({ 'bench.step_ms@500': 1.2346, 'bench.phase_ms.brain@500': 0.5 });
        expect(formatLines(metrics)).toBe('bench.step_ms@500 1.2346\nbench.phase_ms.brain@500 0.5');
    });
});

describe('recordMetrics', () => {
    const all = { 'bench.step_ms@100': 1.5, 'bench.phase_ms.brain@100': 0.5 };

    it('records the step and each phase with phase and agents attributes', () => {
        const record = vi.fn();
        recordMetrics({ enabled: true, record, shutdown: async () => {} }, all);

        expect(record).toHaveBeenCalledWith('sim.step_ms', 1.5, { phase: 'step', agents: 100 });
        expect(record).toHaveBeenCalledWith('sim.step_ms', 0.5, { phase: 'brain', agents: 100 });
    });

    it('records nothing when disabled', () => {
        const record = vi.fn();
        recordMetrics({ enabled: false, record, shutdown: async () => {} }, all);

        expect(record).not.toHaveBeenCalled();
    });
});

describe('compareStep', () => {
    it('passes within 15% and fails beyond it, reporting the change', () => {
        expect(compareStep(4, 4.5).ok).toBe(true);
        const slow = compareStep(4, 5);
        expect(slow.ok).toBe(false);
        expect(slow.message).toContain('baseline 4 ms');
        expect(slow.message).toContain('measured 5 ms');
        expect(slow.message).toContain('+25.0%');
    });

    it('passes a speed-up', () => {
        expect(compareStep(4, 2).ok).toBe(true);
    });

    it('rejects a missing baseline', () => {
        expect(() => compareStep(0, 1)).toThrow('baseline');
    });
});

describe('bench-check main', () => {
    /**
     * @param {number} baseline the baseline step time
     * @param {number} measured the measured step time
     * @returns {number} the exit code main returns for them
     */
    function run(baseline, measured) {
        const dir = mkdtempSync(join(tmpdir(), 'bench-check-'));
        const baselinePath = join(dir, 'baseline.json');
        const measuredPath = join(dir, 'measured.json');
        writeFileSync(baselinePath, JSON.stringify({ 'bench.step_ms@500': baseline }));
        writeFileSync(measuredPath, JSON.stringify({ 'bench.step_ms@500': measured }));
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            return main(baselinePath, measuredPath);
        } finally {
            log.mockRestore();
        }
    }

    it('exits 0 within 15% of the baseline', () => {
        expect(run(4, 4.4)).toBe(0);
    });

    it('exits 1 more than 15% above the baseline', () => {
        expect(run(4, 4.8)).toBe(1);
    });
});

describe('tracked variants', () => {
    it("suffix the size in every key and use today's defaults plus their own overrides", () => {
        expect(formatMetrics(500, 1, { brain: 2 }, 'w7680')).toEqual({
            'bench.step_ms@500w7680': 1,
            'bench.phase_ms.brain@500w7680': 2,
        });
        expect(TRACKED_VARIANTS.map((v) => v.suffix)).toEqual(['merit', 'w7680']);
        expect(createConfig(TRACKED_VARIANTS[1].overrides)).toMatchObject({ worldWidth: 7680, worldHeight: 4320 });
        expect(createConfig(TRACKED_VARIANTS[0].overrides)).toMatchObject({
            meritBirthBoost: 0.25,
            capBirthsEnabled: true,
        });
        expect(createConfig(TRACKED_VARIANTS[0].overrides).maxFood).toBe(DEFAULTS.maxFood);
    });
});

describe('benchConfig', () => {
    it('holds the population at the size on every tick, so a base and head time the same world', () => {
        const size = 40;
        const brain = cloneWithNoisePolicy();
        const world = createWorld(benchConfig(size, { seed: 3 }), brain);
        let lowest = world.population;
        for (let i = 0; i < 1500; i++) {
            step(world, brain);
            lowest = Math.min(lowest, world.population);
        }
        expect(lowest).toBe(size);
    });

    it('keeps the overrides and pins the population keys over them', () => {
        const config = benchConfig(25, { meritMateBonus: 0, minAgents: 3, floorTrigger: 1 });
        expect(config.meritMateBonus).toBe(0);
        expect([config.initialAgents, config.minAgents, config.maxAgents, config.floorTrigger]).toEqual([
            25, 25, 25, 25,
        ]);
    });
});
