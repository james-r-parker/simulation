import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getPolicy, LIVE_POLICY } from '../../js/evo/policies/index.js';
import { createHarness, SMALL_CONFIG } from './helpers/host-harness.js';
import { driveGolden, effectStreamHash } from './helpers/golden-drive.js';
import { RING_SLOTS } from '../../js/worker/snapshot-ring.js';
import { scaleTimeout } from '../../scripts/lib/test-timeout.mjs';

const { cases } = JSON.parse(readFileSync(new URL('../sim/golden.json', import.meta.url), 'utf8'));
const byName = Object.fromEntries(cases.map((/** @type {any} */ c) => [c.name, c]));
const TIMEOUT_MS = scaleTimeout(300_000);

/** The FNV hash of the busy golden world's effect stream (every effect record, in order). A self-pin; re-pinned by the one kill rule (metric-trust T14), which drops one HunterKill record, again by the eat choice becoming the default (eat-choice T13), by the graze hold (eat-choice T18), by grazeThrust 0.6 (eat-choice T28), by the hunter's eyes (senses-and-motor T20), by killGorgeShare 0.4 (honest-budgets T37), and by smoke aimed at a hunter in front (role-budget, 2026-11-22), which lands more blinding records, and by smoke aimed along the sensed threat ray (perf/smoke-aim-local-sensing), which lands fewer (823 records), then by the smoke decoy (docs/designs/smoke-decoy.md): a hunter whose rays meet a fresh cloud acts on it (910 records), then by the step 5 defaults (the sprint store, the shove and the status effects are on: 1098 records). Re-pinned again when a still body reads fainter at range (stillness.md, E-ST-3): 922 records.
 */
const BUSY_EFFECT_HASH = 'a65e9e31682d9c5f';
const BUSY_EFFECT_RECORDS = 922;

describe('the golden world through the host', () => {
    it(
        'reaches the golden world hash for the default case with uneven slices, select, setLenses and a full snapshot ring',
        () => {
            const { hash, harness } = driveGolden(byName.default, { keep: Infinity, slices: 11 });
            expect(hash).toBe(byName.default.worldHash);
            expect(harness.of('snapshot')).toHaveLength(RING_SLOTS);
            expect(harness.of('log').some((m) => m.record.event === 'SnapshotSkipped')).toBe(true);
            expect(harness.of('error')).toHaveLength(0);
        },
        TIMEOUT_MS,
    );

    it(
        'reaches the golden world hash for the busy case and yields the pinned effect stream, whatever the slicing',
        () => {
            const a = driveGolden(byName.busy, { keep: 2, slices: 3 });
            const b = driveGolden(byName.busy, { keep: 1, slices: 29 });
            expect(a.hash).toBe(byName.busy.worldHash);
            expect(b.hash).toBe(byName.busy.worldHash);
            const effectsA = effectStreamHash(a.harness);
            const effectsB = effectStreamHash(b.harness);
            expect(effectsA.dropped).toBe(0);
            expect(effectsB).toEqual(effectsA);
            expect(effectsA).toEqual({ hash: BUSY_EFFECT_HASH, records: BUSY_EFFECT_RECORDS, dropped: 0 });
        },
        TIMEOUT_MS,
    );
});

describe('a long run of the live policy', () => {
    it(
        'keeps every log and queue at a constant capacity over 20000 ticks',
        () => {
            const createPolicy = (/** @type {any} */ options) => getPolicy(LIVE_POLICY).create(options);
            const h = createHarness({ keep: 2, createPolicy });
            h.send({
                type: 'init',
                seed: 4,
                config: { ...SMALL_CONFIG, maturityTicks: 200, reproductionCooldown: 150 },
            });
            h.send({ type: 'setSpeed', ticksPerSecond: 960 });
            const sizes = () => {
                const { observer, effects, live, world } = h.run();
                return [
                    observer.deaths.capacity,
                    observer.series.capacity,
                    effects.u32.length,
                    live.pending.length <= 32 ? 0 : 1,
                    observer.slotOf.size <= world.config.maxAgents ? 0 : 1,
                ];
            };
            let warm = null;
            while (h.run().world.tick < 20000) {
                h.advance(20);
                if (warm === null && h.run().world.tick >= 5000) {
                    warm = sizes();
                }
            }
            expect(h.of('error')).toHaveLength(0);
            expect(sizes()).toEqual(warm);
            expect(h.run().observer.deathsDrained).toBeGreaterThan(100);
            expect(h.run().observer.deaths.capacity).toBeLessThanOrEqual(1024);
            expect(h.of('stats').length).toBeGreaterThan(50);
        },
        TIMEOUT_MS,
    );
});
