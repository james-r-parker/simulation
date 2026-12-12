// A heard call raises `rallied` on a kin hunter, once per call (docs/designs/status-effects.md, "The social effects").

import { describe, expect, it } from 'vitest';
import { CH_THREAT, OUTPUT_COUNT, OUTPUT_INDEX } from '../../js/sim/brain-layout.js';
import { ENERGY_SOURCE, addEnergy } from '../../js/sim/energy.js';
import { EFFECT, effectFactor, fadeEffects, liveOf } from '../../js/sim/effects.js';
import { noteAnswered } from '../../js/sim/effect-social.js';
import { freeAgent } from '../../js/sim/world.js';
import { CREDIT_STRIDE, HEARD_FROM_STRIDE } from '../../js/sim/agent-arrays.js';
import { FORAGER, PREDATOR } from './helpers/bite-stage.js';
import { hold, pack, stacks, tick } from './helpers/pack-stage.js';
import { addAgent } from './helpers/sense-world.js';

describe('rallied', () => {
    it('gives a kin hunter one stack on the tick it first hears a hunt call, not one for each tick the call lasts', () => {
        const w = pack();
        hold(w, 0, OUTPUT_INDEX.HUNT);
        tick(w);
        expect(stacks(w, 1, 'rallied')).toBe(1);
        w.outputs[0 * OUTPUT_COUNT + OUTPUT_INDEX.HUNT] = 0;
        for (let t = 0; t < 8; t++) {
            tick(w);
        }
        expect(stacks(w, 1, 'rallied')).toBe(1);
        const row = HEARD_FROM_STRIDE + 3;
        expect([...w.heardFrom.subarray(row, row + 3)]).toEqual([0, w.genomeId[0], 0]);
    });

    it('gives a hearer whose body straddles a grid cell edge one stack, not one for each cell it is in', () => {
        const w = pack();
        w.x[1] = 695; // the hash cells are 140 wide, so a body of size 20 at 695 is in the cells either side of 700
        hold(w, 0, OUTPUT_INDEX.HUNT);
        tick(w);
        expect(stacks(w, 1, 'rallied')).toBe(1);
    });

    it('gives a second stack for a second call, and stops at 3', () => {
        const w = pack({ huntCallCost: 0 });
        hold(w, 0, OUTPUT_INDEX.HUNT);
        const seen = [];
        for (let t = 0; t < 50; t++) {
            tick(w);
            seen.push(stacks(w, 1, 'rallied'));
        }
        expect(seen[0]).toBe(1);
        expect(seen[10]).toBe(2);
        expect(seen[20]).toBe(3);
        expect(seen[49]).toBe(3);
    });

    it('gives a hearer in range of two live calls exactly one stack from each, not one a tick', () => {
        const w = pack({ huntCallCost: 0 });
        const second = addAgent(w, 650, 500, 20);
        w.spec[second] = PREDATOR;
        addEnergy(w, second, 100, ENERGY_SOURCE.INITIAL);
        w.parentB[1] = w.genomeId[second];
        hold(w, 0, OUTPUT_INDEX.HUNT);
        hold(w, second, OUTPUT_INDEX.HUNT);
        for (let t = 0; t < 6; t++) {
            tick(w);
            expect(stacks(w, 1, 'rallied'), `tick ${t}`).toBe(2);
        }
    });

    it('costs two hunters that only call at each other the rally burn and no hoarse stack, against two silent hunters', () => {
        const calling = pack({ rallyBurn: 0.5, huntCallCost: 0 });
        calling.parentA[0] = calling.genomeId[1];
        hold(calling, 0, OUTPUT_INDEX.HUNT);
        hold(calling, 1, OUTPUT_INDEX.HUNT);
        const silent = pack({ rallyBurn: 0.5, huntCallCost: 0 });
        for (let t = 0; t < 20; t++) {
            tick(calling);
            tick(silent);
        }
        for (const slot of [0, 1]) {
            expect(stacks(calling, slot, 'hoarse')).toBe(0);
            expect(stacks(calling, slot, 'rallied')).toBeGreaterThan(0);
            expect(liveOf(calling, slot, 'passiveLoss')).toBeGreaterThan(liveOf(silent, slot, 'passiveLoss'));
        }
    });

    it('gives nothing for its own call, to a non-kin, to a non-hunter, or below hearThreshold', () => {
        for (const [name, over, edit] of /** @type {[string, Record<string, any>, (w: any) => void][]} */ ([
            ['non-kin', {}, (w) => (w.parentA[1] = 0)],
            ['non-hunter', {}, (w) => (w.spec[1] = FORAGER)],
            ['far', {}, (w) => (w.x[1] = 790)],
            ['a high threshold', { hearThreshold: 0.99 }, () => {}],
        ])) {
            const w = pack(over);
            edit(w);
            hold(w, 0, OUTPUT_INDEX.HUNT);
            tick(w);
            expect(stacks(w, 1, 'rallied'), name).toBe(0);
            expect(stacks(w, 0, 'rallied'), `${name}: the caller`).toBe(0);
        }
    });

    it('boosts thrust and burns the standing cost by the body nerve', () => {
        const w = pack({ rallyBurn: 0.2 });
        hold(w, 0, OUTPUT_INDEX.HUNT);
        tick(w);
        w.lanes.nerve[1] = 3;
        expect(effectFactor(w, 1, EFFECT.RALLIED, 'maxThrust')).toBeCloseTo(1 + 0.1 * 3, 12);
        expect(effectFactor(w, 1, EFFECT.RALLIED, 'passiveLoss')).toBeCloseTo(1 + 0.2 * 3, 12);
        expect(effectFactor(w, 1, EFFECT.RALLIED, 'temperatureGainMove')).toBeCloseTo(1 + 0.2 * 3, 12);
    });
});

/**
 * @param {Record<string, any>} [over] config overrides
 * @returns {any} a forager that can call an alarm (slot 0, x 500) and a forager 100 away (slot 1), not kin
 */
function herd(over = {}) {
    const w = pack({ alertBoost: 0.2, alertGraze: 0.25, ...over });
    w.spec[0] = FORAGER;
    w.spec[1] = FORAGER;
    w.parentA[1] = 0;
    return w;
}

/**
 * @param {any} w the world
 * @param {boolean} threat whether the caller has a threat on its rays
 * @returns {void}
 */
function alarmWith(w, threat) {
    hold(w, 0, OUTPUT_INDEX.ALARM);
    w.inputs[CH_THREAT] = threat ? 1 : 0;
}

describe('alert', () => {
    it('gives a non-hunter one stack for an alarm with a threat on the caller rays, once per call, kin or not', () => {
        const w = herd();
        alarmWith(w, true);
        tick(w);
        expect(stacks(w, 1, 'alert')).toBe(1);
        w.outputs[OUTPUT_INDEX.ALARM] = 0;
        for (let t = 0; t < 8; t++) {
            tick(w);
        }
        expect(stacks(w, 1, 'alert')).toBe(1);
        expect(stacks(w, 0, 'alert')).toBe(0);
        const row = HEARD_FROM_STRIDE;
        expect([...w.heardFrom.subarray(row, row + 3)]).toEqual([0, w.genomeId[0], 0]);
    });

    it('gives a non-hunter whose body straddles a grid cell edge one stack for an alarm, not one for each cell', () => {
        const w = herd();
        w.x[1] = 695;
        alarmWith(w, true);
        tick(w);
        expect(stacks(w, 1, 'alert')).toBe(1);
    });

    it('gives nothing for an alarm with nothing in view, to a hunter, or below hearThreshold', () => {
        for (const [
            name,
            over,
            threat,
            edit,
        ] of /** @type {[string, Record<string, any>, boolean, (w: any) => void][]} */ ([
            ['no threat', {}, false, () => {}],
            ['a hunter', {}, true, (w) => (w.spec[1] = PREDATOR)],
            ['a high threshold', { hearThreshold: 0.99 }, true, () => {}],
        ])) {
            const w = herd(over);
            edit(w);
            alarmWith(w, threat);
            tick(w);
            expect(stacks(w, 1, 'alert'), name).toBe(0);
        }
    });

    it('stops at 2 stacks, and boosts turn and sprint by the body nerve', () => {
        const w = herd({ alarmCost: 0 });
        alarmWith(w, true);
        for (let t = 0; t < 40; t++) {
            tick(w);
        }
        expect(stacks(w, 1, 'alert')).toBe(2);
        w.lanes.nerve[1] = 2;
        expect(effectFactor(w, 1, EFFECT.ALERT, 'maxTurn')).toBeCloseTo(1 + 0.2 * 2 * 2, 12);
        expect(effectFactor(w, 1, EFFECT.ALERT, 'sprintBoost')).toBeCloseTo(1 + 0.2 * 2 * 2, 12);
    });

    it('costs grazing thrust a stack while the body grazes, and nothing while it does not', () => {
        const w = herd();
        w['effect.alert.stacks'][1] = 2;
        expect(effectFactor(w, 1, EFFECT.ALERT_GRAZING, 'maxThrust')).toBe(1);
        hold(w, 1, OUTPUT_INDEX.BITE);
        expect(effectFactor(w, 1, EFFECT.ALERT_GRAZING, 'maxThrust')).toBeCloseTo(1 - 0.25 * 2, 12);
        w['effect.alert.stacks'][1] = 0;
        expect(effectFactor(w, 1, EFFECT.ALERT_GRAZING, 'maxThrust')).toBe(1);
    });
});

describe('the call bookkeeping at neutral numbers (status-effects T28)', () => {
    const NEUTRAL = { rallyThrust: 0, rallyBurn: 0, answeredBite: 0, hoarseFactor: 1 };

    it('keeps no heardFrom, no rally and no hoarse stack while every number of rallied, answered and hoarse is neutral', () => {
        const alone = pack(NEUTRAL);
        alone.parentA[1] = 0; // an unanswered call: it would earn a hoarse stack
        hold(alone, 0, OUTPUT_INDEX.HUNT);
        tick(alone);
        expect(stacks(alone, 0, 'hoarse')).toBe(0);
        const kin = pack(NEUTRAL);
        hold(kin, 0, OUTPUT_INDEX.HUNT);
        tick(kin);
        expect(stacks(kin, 1, 'rallied')).toBe(0);
        expect([...kin.heardFrom.subarray(HEARD_FROM_STRIDE + 3, HEARD_FROM_STRIDE + 6)]).toEqual([0, 0, 0]);
    });

    it.each([
        ['rallyThrust', 0.1],
        ['rallyBurn', 0.1],
        ['answeredBite', 0.1],
        ['hoarseFactor', 2],
    ])('runs the rally and the settle once %s is %s', (key, value) => {
        const kin = pack({ ...NEUTRAL, [key]: value });
        hold(kin, 0, OUTPUT_INDEX.HUNT);
        tick(kin);
        expect(stacks(kin, 1, 'rallied')).toBe(1);
        const alone = pack({ ...NEUTRAL, [key]: value });
        alone.parentA[1] = 0;
        hold(alone, 0, OUTPUT_INDEX.HUNT);
        tick(alone);
        expect(stacks(alone, 0, 'hoarse')).toBe(1);
    });
});

/** The slots of `twoParents`. */
const A = 0;
const CHILD = 1;

/**
 * @param {Record<string, any>} [over] config overrides
 * @returns {{w: any, b: number, victim: number}} `pack` with a second parent B at x 650, which calls cost nothing, and a
 *   far forager for the child to kill; both callers hold two `hoarse` stacks, so an answer is seen to take one off
 */
function twoParents(over = {}) {
    const w = pack({ huntCallCost: 0, answeredBite: 0.1, ...over });
    const b = addAgent(w, 650, 500, 20);
    w.spec[b] = PREDATOR;
    addEnergy(w, b, 100, ENERGY_SOURCE.INITIAL);
    w.parentB[CHILD] = w.genomeId[b];
    const victim = addAgent(w, 1500, 900, 20);
    w.spec[victim] = FORAGER;
    w['effect.hoarse.stacks'][A] = 2;
    w['effect.hoarse.stacks'][b] = 2;
    return { w, b, victim };
}

/**
 * Runs the signal phase to `until`, each caller holding `HUNT` only on its own ticks.
 * @param {any} w the world
 * @param {Record<number, number[]>} calls the callers by slot, each with the ticks it calls on
 * @param {number} until the tick to stop before
 * @returns {void}
 */
function callOn(w, calls, until) {
    while (w.tick < until) {
        for (const [slot, ticks] of Object.entries(calls)) {
            w.outputs[Number(slot) * OUTPUT_COUNT + OUTPUT_INDEX.HUNT] = ticks.includes(w.tick) ? 1 : 0;
        }
        tick(w);
    }
}

/**
 * The child kills the victim, which `biter` bit the tick before.
 * @param {any} w the world
 * @param {number} biter the previous biter
 * @param {number} victim the victim
 * @returns {{answered: number, hoarse: number}} what the kill gave the biter
 */
function killAfter(w, biter, victim) {
    w.prevBiter[victim] = w.genomeId[biter];
    w.prevBiteTick[victim] = w.tick - 1;
    noteAnswered(w, CHILD, victim);
    return { answered: stacks(w, biter, 'answered'), hoarse: stacks(w, biter, 'hoarse') };
}

const CREDITED = { answered: 1, hoarse: 1 };
const REFUSED = { answered: 0, hoarse: 2 };

describe('the caller a rally is credited to (status-effects T19a)', () => {
    it('does not credit a caller whose call the cap refused, which adds no stack and leaves the timer alone', () => {
        const { w, b, victim } = twoParents();
        callOn(w, { [A]: [0, 10, 20] }, 21);
        expect(stacks(w, CHILD, 'rallied')).toBe(3);
        w['effect.rallied.ticks'][CHILD] = 77;
        callOn(w, { [b]: [21] }, 22);
        expect([stacks(w, CHILD, 'rallied'), w['effect.rallied.ticks'][CHILD]]).toEqual([3, 77]);
        expect(stacks(w, b, 'hoarse')).toBe(2); // the capped call was still heard: an unheard one adds a stack
        expect(killAfter(w, b, victim)).toEqual(REFUSED);
        expect(killAfter(w, A, victim)).toEqual(CREDITED);
    });

    it('credits the later of two callers whose calls were both accepted, and not the earlier', () => {
        const { w, b, victim } = twoParents();
        callOn(w, { [A]: [0], [b]: [5] }, 6);
        expect(stacks(w, CHILD, 'rallied')).toBe(2);
        expect(killAfter(w, A, victim)).toEqual(REFUSED);
        expect(killAfter(w, b, victim)).toEqual(CREDITED);
    });

    it('credits the caller that took the last free stack when two call in one tick', () => {
        const { w, b, victim } = twoParents();
        callOn(w, { [A]: [0, 10, 20], [b]: [20] }, 21);
        expect(stacks(w, CHILD, 'rallied')).toBe(3);
        expect(killAfter(w, b, victim)).toEqual(REFUSED);
        expect(killAfter(w, A, victim)).toEqual(CREDITED);
    });

    it('keeps the credit when the capped call reaches the hearer once for each hash cell it covers', () => {
        const { w, b, victim } = twoParents();
        w.x[CHILD] = 695;
        callOn(w, { [A]: [0, 10, 20], [b]: [21] }, 22);
        expect(stacks(w, CHILD, 'rallied')).toBe(3);
        expect(killAfter(w, b, victim)).toEqual(REFUSED);
        expect(killAfter(w, A, victim)).toEqual(CREDITED);
    });

    it('credits nobody once the last accepted caller is dead or its slot holds another body', () => {
        for (const replaced of [false, true]) {
            const { w, b, victim } = twoParents();
            callOn(w, { [b]: [0], [A]: [5] }, 6);
            freeAgent(w, A);
            if (replaced) {
                expect(addAgent(w, 500, 500, 20)).toBe(A);
                w.genomeId[A] = 999;
            }
            expect(killAfter(w, A, victim).answered, `replaced ${replaced}`).toBe(0);
            expect(killAfter(w, b, victim), `replaced ${replaced}`).toEqual(REFUSED);
        }
    });

    it('forgets the caller when the rally expires or the hearer dies, and then credits nobody', () => {
        const { w, victim } = twoParents({ rallyTicks: 2 });
        const credit = () => [...w.ralliedBy.subarray(CHILD * CREDIT_STRIDE, (CHILD + 1) * CREDIT_STRIDE)];
        callOn(w, { [A]: [0] }, 1);
        expect(credit()).toEqual([A, w.genomeId[A]]);
        fadeEffects(w);
        expect(credit()).toEqual([A, w.genomeId[A]]);
        fadeEffects(w);
        expect(stacks(w, CHILD, 'rallied')).toBe(0);
        expect(credit()).toEqual([0, 0]);
        expect(killAfter(w, A, victim)).toEqual(REFUSED);
        callOn(w, { [A]: [20] }, 21);
        expect(credit()).toEqual([A, w.genomeId[A]]);
        freeAgent(w, CHILD);
        expect(credit()).toEqual([0, 0]);
    });

    it('travels with the per-slot rows: a world restored from them pays the same caller', () => {
        const { w, b, victim } = twoParents();
        callOn(w, { [A]: [0, 10, 20], [b]: [21] }, 22);
        const restored = twoParents().w;
        restored.tick = w.tick;
        w.agentRows.forEach((/** @type {any} */ rows, /** @type {number} */ i) => {
            restored.agentRows[i].array.set(rows.array);
        });
        expect(killAfter(restored, b, victim)).toEqual(REFUSED);
        expect(killAfter(restored, A, victim)).toEqual(CREDITED);
    });
});
