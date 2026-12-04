import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createConfig } from '../../js/sim/config.js';
import { createPreStep5Config } from '../helpers/pre-step5.js';
import { reflexBars } from '../../js/evo/reflex-bars.js';
import { defenderTurnBar } from '../../js/evo/reflex-bars-hunter.js';
import { HAND_SET } from '../../js/evo/reflex-bars-hand.js';

const bar = (/** @type {any} */ bars, /** @type {string} */ name) =>
    bars.sources.find((/** @type {any} */ s) => s.bar === name);
const STEP5_D = createConfig(JSON.parse(readFileSync('evals/role-budget/step5-d.json', 'utf8')));

describe('the predator bars on a red row', () => {
    const bars = reflexBars(createPreStep5Config());

    it('keep the hand-set numbers and name the status of the row', () => {
        expect(bars.predator).toEqual(HAND_SET.predator);
        for (const name of ['predator.turn', 'predator.thrust']) {
            expect(bar(bars, name)).toMatchObject({
                source: 'hand-set',
                row: 'predator:forager',
                rowStatus: 'impossible',
            });
        }
    });
});

describe.each([
    ['the defaults', createConfig()],
    ['step5-d.json', STEP5_D],
])('the predator bars on a green row (%s)', (_name, config) => {
    const bars = reflexBars(config);

    it('derive the turn and the thrust from the row, not from HAND_SET', () => {
        expect(bar(bars, 'predator.turn')).toMatchObject({ source: 'budget', row: 'predator:forager' });
        expect(bar(bars, 'predator.thrust')).toMatchObject({ source: 'budget', row: 'predator:forager' });
        expect(bars.predator.turn).not.toBe(HAND_SET.predator.turn);
        expect(bars.predator.turn).toBeGreaterThan(0);
        expect(bars.predator.turn).toBeLessThan(1);
        expect(bars.predator.thrust).toBeGreaterThan(0);
        expect(bars.predator.thrust).toBeLessThan(1);
    });

    it('keep the sprint and bite bars hand-set and say the row counts ticks, not a share', () => {
        expect(bar(bars, 'role.bite')).toMatchObject({ source: 'hand-set', rowStatus: 'ok' });
        expect(bar(bars, 'role.bite').note).toContain('not a share of an output');
        expect(bars.role.sprint).toEqual(HAND_SET.role.sprint);
    });

    it('a slower turn rate needs a larger turn share', () => {
        const slow = reflexBars(createConfig({ ...config, maxTurn: config.maxTurn * 0.5 }));
        expect(slow.predator.turn).toBeGreaterThan(bars.predator.turn);
    });
});

describe('defenderTurnBar', () => {
    const row = (/** @type {any} */ turn) =>
        /** @type {any} */ ({ name: 'defender:predator', status: 'ok', cells: { turn } });

    it('derives the turn from a turn step with slack', () => {
        const { turn, source } = defenderTurnBar(createConfig(), row({ margin: 3, status: 'tight' }));
        expect(turn).toBeGreaterThan(0);
        expect(turn).toBeLessThanOrEqual(1);
        expect(source).toMatchObject({ source: 'budget', row: 'defender:predator' });
    });

    it('keeps the hand-set bar when the step is not read or impossible', () => {
        for (const step of [{ margin: null, status: 'n/a' }, { margin: null, status: 'impossible' }, undefined]) {
            const { turn, source } = defenderTurnBar(createConfig(), row(step));
            expect(turn).toBe(HAND_SET.role.turn);
            expect(source.source).toBe('hand-set');
        }
    });
});
