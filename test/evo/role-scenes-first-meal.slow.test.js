import { describe, expect, it } from 'vitest';
import { createConfig } from '../../js/sim/config.js';
import { playFirstMeal } from '../../js/evo/role-scenes-first-meal.js';
import { scaleTimeout } from '../../scripts/lib/test-timeout.mjs';

const world = createConfig({});

describe('playFirstMeal', () => {
    // Two 48-agent worlds: 4.7 s alone (2026-12-01).
    it(
        'an entrant that heads for the patch eats more often than one that walks straight, over the same seeded points',
        () => {
            const reach = playFirstMeal(world, { spec: 'forager', rule: 'entrant', mode: 'reach', count: 48, seed: 4 });
            const find = playFirstMeal(world, { spec: 'forager', rule: 'entrant', mode: 'find', count: 48, seed: 4 });
            expect(reach.outcome.share).toBeGreaterThan(find.outcome.share);
            expect(reach.outcome.eaten).toBe(Math.round(reach.outcome.share * 48));
        },
        scaleTimeout(120_000),
    );

    // Three 24-agent worlds: 3.5 s alone (2026-12-01), 6.8 to 7.0 s beside other tests.
    it(
        'replays bit for bit from the seed, and a different seed gives different points',
        () => {
            const a = playFirstMeal(world, { spec: 'forager', rule: 'entrant', mode: 'find', count: 24, seed: 9 });
            expect(
                playFirstMeal(world, { spec: 'forager', rule: 'entrant', mode: 'find', count: 24, seed: 9 }),
            ).toEqual(a);
            const b = playFirstMeal(world, { spec: 'forager', rule: 'entrant', mode: 'find', count: 24, seed: 10 });
            expect(b.outcome.meanTicks).not.toBe(a.outcome.meanTicks);
        },
        scaleTimeout(30_000),
    );
});
