// The exposure report on real worlds whose bodies call often (both call thresholds at 0, calls free), at neutral strengths.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { attachExposure, createExposure, readExposure, stepExposure } from '../js/evo/effect-exposure.js';
import { cloneWithNoisePolicy } from '../js/sim/birth-policy.js';
import { createConfig } from '../js/sim/config.js';
import { EFFECT } from '../js/sim/effects.js';
import { EVENT, EVENT_STRIDE, EVENT_TYPE } from '../js/sim/events.js';
import { createWorld } from '../js/sim/spawn.js';
import { step } from '../js/sim/step.js';
import { hashWorld } from '../js/sim/world-hash.js';
import { runExposure } from '../scripts/effect-exposure.mjs';
import { scaleTimeout } from '../scripts/lib/test-timeout.mjs';

const LOUD = { huntCallThreshold: 0, alarmThreshold: 0, huntCallCost: 0, alarmCost: 0 };
const dir = mkdtempSync(join(tmpdir(), 'effect-exposure-'));
const config = join(dir, 'loud.json');
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('the exposure report of a world that calls', () => {
    /** @type {Record<string, any>} */
    let report;
    /** @type {string[]} */
    const lines = [];
    const out = join(dir, 'report.json');

    beforeAll(async () => {
        writeFileSync(config, JSON.stringify({ ...LOUD, instinctWeight: 0 }));
        const argv = ['--seeds', '1,2', '--ticks', '1500', '--burn-in', '0', '--config', config, '--json', out];
        report = await runExposure(argv, (line) => lines.push(line));
    }, scaleTimeout(60000));

    it('keeps neutral stacks apart from effects: alert and hoarse are held at strength 0 and change nothing', () => {
        const { alert, hoarse, chilled } = report.pool.effects;
        expect(alert.stackTicks).toBeGreaterThan(0);
        expect(alert.changedTicks).toBe(0);
        expect(hoarse.stackTicks).toBeGreaterThan(0);
        expect(hoarse.changedTicks).toBe(0);
        expect(chilled.changedTicks).toBe(chilled.stackTicks);
    });

    it('leaves the repeat visits of a body in several hash cells out of every step of a call', () => {
        for (const counts of [report.pool.calls.hunt, report.pool.calls.alarm]) {
            expect(counts.repeats).toBeGreaterThan(0);
            expect(counts.listens).toBeGreaterThanOrEqual(counts.inRange);
            expect(counts.inRange).toBeGreaterThanOrEqual(counts.loud);
            expect(counts.loud).toBeGreaterThanOrEqual(counts.eligible + counts.off);
            expect(counts.eligible).toBe(counts.applied + counts.capped);
        }
        expect(report.pool.calls.alarm.applied).toBeGreaterThan(0);
    });

    it('prints the report and writes its JSON', () => {
        expect(lines[0]).toBe('effect exposure: seeds 1, 2, ticks 0 to 1500');
        expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual(JSON.parse(JSON.stringify(report)));
    });

    it(
        'reads the same on worker threads',
        async () => {
            const argv = ['--seeds', '1,2', '--ticks', '1500', '--burn-in', '0', '--config', config, '--workers', '2'];
            expect(await runExposure(argv, () => {})).toEqual(report);
        },
        scaleTimeout(60000),
    );
});

describe('the diagnostic callback on a live world', () => {
    it(
        'counts what the events say was raised, and leaves the world as a run without it',
        () => {
            const policy = cloneWithNoisePolicy();
            const plain = createWorld(createConfig({ ...LOUD, seed: 3 }), policy);
            const watched = createWorld(createConfig({ ...LOUD, seed: 3 }), policy);
            const exposure = createExposure({ seed: 3 });
            attachExposure(exposure, watched);
            const raised = { [EFFECT.ALERT]: 0, [EFFECT.RALLIED]: 0 };
            for (let t = 0; t < 600; t++) {
                step(plain, policy);
                step(watched, policy);
                stepExposure(exposure, watched);
                for (let o = 0; o < watched.events.count * EVENT_STRIDE; o += EVENT_STRIDE) {
                    const effect = watched.events.data[o + EVENT.EFFECT_APPLIED.EFFECT];
                    if (watched.events.data[o] === EVENT_TYPE.EFFECT_APPLIED && effect in raised) {
                        raised[effect] += 1;
                    }
                }
            }
            const { calls } = readExposure(exposure);
            expect(calls.alarm.applied).toBe(raised[EFFECT.ALERT]);
            expect(calls.hunt.applied).toBe(raised[EFFECT.RALLIED]);
            expect(calls.alarm.applied + calls.hunt.applied).toBeGreaterThan(0);
            expect(hashWorld(watched)).toBe(hashWorld(plain));
        },
        scaleTimeout(60000),
    );
});
