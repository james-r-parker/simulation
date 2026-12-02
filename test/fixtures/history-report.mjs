// Synthetic eval reports for the history and trend tests (docs/designs/improvement-loop.md, Phase 1).
import { configHash } from '../../js/sim/config.js';

const CONFIG = { maxAgents: 100 };

/** Seed-to-seed spread, so an interval has width and no value is null. */
const jitter = (/** @type {number} */ i) => ((i * 7) % 5) * 0.01;

/**
 * @param {Record<string, number | null>} levels each metric's level (null: the metric is null on every seed)
 * @param {{sha?: string, seeds?: number, firstSeed?: number, ticks?: number, policy?: string,
 *   config?: Record<string, unknown>}} [over]
 * @returns {Record<string, any>} a report whose metrics sit at their level times (1 + the jitter)
 */
export function report(
    levels,
    { sha = 'aaa', seeds = 16, firstSeed = 1, ticks = 200000, policy = 'map-elites-v6', config = CONFIG } = {},
) {
    const seedList = Array.from({ length: seeds }, (_, i) => i + firstSeed);
    const metrics = Object.fromEntries(
        Object.entries(levels).map(([name, level]) => {
            const values = seedList.map((_, i) => (level === null ? null : level * (1 + jitter(i))));
            const present = values.filter((v) => v !== null);
            const mean = present.length === 0 ? null : present.reduce((a, b) => a + b, 0) / present.length;
            return [name, { values, reasons: values.map((v) => (v === null ? 'none' : null)), mean, sd: 0 }];
        }),
    );
    return {
        version: 1,
        policy,
        fitnessName: 'v6',
        config,
        configHash: configHash(config),
        ticks,
        seeds: seedList,
        sha,
        metrics,
    };
}
