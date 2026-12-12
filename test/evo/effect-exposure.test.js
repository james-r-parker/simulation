// The exposure reducer on hand-counted fixtures (docs/designs/status-effects.md, "Exposure and interaction checks").

import { describe, expect, it } from 'vitest';
import {
    attachExposure,
    createExposure,
    noteCallMade,
    noteHearing,
    noteHunterDied,
    noteRallied,
    readExposure,
    signedPack,
    stepExposure,
    tickExposure,
    weakLink,
} from '../../js/evo/effect-exposure.js';
import { MODEL_DEFAULTS } from '../../js/evo/role-budget-model.js';
import { budgetPack } from '../../js/evo/role-budget-pack.js';
import { OUTPUT_INDEX } from '../../js/sim/brain-layout.js';
import { HEARD } from '../../js/sim/effect-hear.js';
import { EFFECT, fadeEffects, raiseOn } from '../../js/sim/effects.js';
import { freeAgent } from '../../js/sim/world.js';
import { EVENT, EVENT_TYPE, pushEvent } from '../../js/sim/events.js';
import { preStep5Arena } from '../helpers/pre-step5.js';
import { allocBody } from '../sim/helpers/body.js';
import { hold, pack, tick } from '../sim/helpers/pack-stage.js';
import { smallWorld } from '../sim/helpers/small-world.js';

const PREDATOR = 1;

/**
 * @param {Record<string, any>} [options] `createExposure` options
 * @param {Record<string, any>} [over] config overrides
 * @returns {{w: any, exposure: any, slots: number[], rally: (slot: number) => void, end: (edit?: () => void) => void}} three
 *   hunters, a reducer, a raise that the reducer is told of, and a tick's end: `edit` (the bites and deaths), the fade, the count
 */
function stage(options = {}, over = {}) {
    const w = smallWorld({ rallyTicks: 3, rallyThrust: 0.1, ...over });
    const slots = [0, 1, 2].map((i) => {
        const slot = allocBody(w, 0);
        w.spec[slot] = PREDATOR;
        w.genomeId[slot] = 100 + i;
        return slot;
    });
    const exposure = createExposure({ seed: 7, ...options });
    const rally = (/** @type {number} */ slot) => {
        if (raiseOn(w, slot, EFFECT.RALLIED, 0)) {
            noteRallied(exposure, w, slot);
        }
    };
    const end = (edit = () => {}) => {
        edit();
        fadeEffects(w);
        tickExposure(exposure, w);
        w.tick += 1;
    };
    return { w, exposure, slots, rally, end };
}

const NONE = { stacks: 0, arrivals: 0, gained: 0, noGain: 0, died: 0, replaced: 0, open: 0, dropped: 0 };

describe('rally episodes', () => {
    it('merges overlapping stacks into one episode that ends with the last, and counts one bite once', () => {
        const { w, exposure, slots, rally, end } = stage();
        rally(slots[0]); // tick 0: would expire at the end of tick 2
        end();
        end();
        rally(slots[0]); // tick 2: both stacks now last to the end of tick 4
        end();
        end(() => (w.ledgerBiteGain[slots[0]] += 5));
        expect(readExposure(exposure).episodes).toEqual({ ...NONE, stacks: 2, arrivals: 1, gained: 1 });
        end(() => (w.ledgerBiteGain[slots[0]] += 5));
        expect(exposure.rows).toHaveLength(0);
        expect(readExposure(exposure).episodes).toEqual({ ...NONE, stacks: 2, arrivals: 1, gained: 1 });
    });

    it('begins a second episode once the first expired, which the first bite does not pay', () => {
        const { w, exposure, slots, rally, end } = stage();
        rally(slots[0]);
        end(() => (w.ledgerKillEnergy[slots[0]] += 5)); // a killing bite on the tick of the stack is a gain
        end();
        end();
        rally(slots[0]);
        end();
        end();
        end();
        expect(readExposure(exposure).episodes).toEqual({ ...NONE, stacks: 2, arrivals: 2, gained: 1, noGain: 1 });
    });

    it('does not pay an episode with a bite made after its last stack expired', () => {
        const { w, exposure, slots, rally, end } = stage();
        rally(slots[0]);
        end();
        end();
        end();
        end(() => (w.ledgerBiteGain[slots[0]] += 5));
        expect(readExposure(exposure).episodes).toEqual({ ...NONE, stacks: 1, arrivals: 1, noGain: 1 });
    });

    it('tells a hunter that died, one whose slot was reused and one still rallied at the end apart', () => {
        const { w, exposure, slots, rally, end } = stage();
        slots.forEach(rally);
        end(() => {
            freeAgent(w, slots[0]);
            freeAgent(w, slots[1]);
            allocBody(w, 0);
            w.genomeId[slots[0]] = 500;
        });
        expect(readExposure(exposure).episodes).toEqual({
            ...NONE,
            stacks: 3,
            arrivals: 3,
            replaced: 1,
            died: 1,
            open: 1,
        });
    });

    it('pays a hunter that bites and dies on one tick, by what it had gained at its death', () => {
        const { w, exposure, slots, rally, end } = stage();
        rally(slots[0]);
        rally(slots[1]);
        end(() => {
            noteHunterDied(exposure, w.genomeId[slots[0]], 9);
            noteHunterDied(exposure, w.genomeId[slots[1]], 0);
            freeAgent(w, slots[0]);
            freeAgent(w, slots[1]);
        });
        expect(readExposure(exposure).episodes).toEqual({ ...NONE, stacks: 2, arrivals: 2, gained: 1, died: 1 });
    });

    it('holds exactly its capacity, and past it drops, says so once and marks the reading invalid', () => {
        /** @type {Record<string, any>[]} */
        const events = [];
        const { w, exposure, slots, rally, end } = stage({
            capacity: 2,
            emit: (/** @type {any} */ e) => events.push(e),
        });
        w.tick = 40;
        rally(slots[0]);
        rally(slots[1]);
        rally(slots[1]); // joins an open episode, so it needs no room
        expect(readExposure(exposure)).toMatchObject({ valid: true, overflow: null });
        expect(events).toEqual([]);
        rally(slots[2]);
        end();
        rally(slots[2]);
        expect(events).toEqual([{ event: 'effects.overflow', seed: 7, tick: 40, capacity: 2 }]);
        const read = readExposure(exposure);
        expect(read).toMatchObject({ valid: false, overflow: events[0] });
        expect(read.episodes).toEqual({ ...NONE, stacks: 5, arrivals: 4, open: 2, dropped: 2 });
    });

    it('marks the reading invalid with nobody listening for the event', () => {
        const { exposure, slots, rally } = stage({ capacity: 0 });
        rally(slots[0]);
        expect(readExposure(exposure)).toMatchObject({ valid: false, overflow: { tick: 0, capacity: 0 } });
    });

    it('throws when an episode is lost from the count', () => {
        const { exposure, slots, rally } = stage();
        rally(slots[0]);
        exposure.rows.pop();
        expect(() => readExposure(exposure)).toThrow('1 rally episodes began but 0 are accounted for (seed 7)');
    });
});

describe('hearings', () => {
    it('counts a triple once, and follows only the first tick of a call to the raise', () => {
        const exposure = createExposure({ seed: 1 });
        const base = { tick: 5, caller: 0, kind: /** @type {'hunt'} */ ('hunt'), starts: true };
        noteCallMade(exposure, 'hunt', 5);
        noteHearing(exposure, { ...base, hearer: 1, result: HEARD.GAINED });
        noteHearing(exposure, { ...base, hearer: 1, result: HEARD.REPEAT });
        noteHearing(exposure, { ...base, hearer: 2, result: HEARD.CAPPED });
        noteHearing(exposure, { ...base, hearer: 3, result: HEARD.UNFIT });
        noteHearing(exposure, { ...base, hearer: 4, result: HEARD.FAINT });
        noteHearing(exposure, { ...base, hearer: 5, result: HEARD.OFF });
        noteHearing(exposure, { ...base, hearer: 1, kind: 'alarm', result: HEARD.UNFIT });
        noteHearing(exposure, { ...base, tick: 6, starts: false, hearer: 1, result: HEARD.LATE });
        const { calls } = readExposure(exposure);
        expect(calls.hunt).toEqual({
            calls: 1,
            listens: 6,
            repeats: 1,
            inRange: 5,
            loud: 4,
            off: 1,
            eligible: 2,
            applied: 1,
            capped: 1,
        });
        expect(calls.alarm).toMatchObject({ calls: 0, listens: 1, inRange: 1, loud: 1, eligible: 0 });
    });
});

describe('body-ticks', () => {
    it('counts a stack apart from a stack that changes the body', () => {
        const { w, exposure, slots, end } = stage({}, { alertGraze: 0, alertBoost: 0, hoarseFactor: 1 });
        raiseOn(w, slots[0], EFFECT.RALLIED, 0); // rallyThrust 0.1 moves a lane
        raiseOn(w, slots[0], EFFECT.HOARSE, 0); // hoarseFactor 1 moves none
        raiseOn(w, slots[1], EFFECT.ALERT, 0); // alertBoost 0 moves none
        raiseOn(w, slots[2], EFFECT.STAGGERED, 0); // closes the bite gate whatever its numbers
        end();
        const { bodyTicks, effects } = readExposure(exposure);
        expect(bodyTicks).toBe(3);
        expect(effects.rallied).toEqual({ stackTicks: 1, changedTicks: 1 });
        expect(effects.hoarse).toEqual({ stackTicks: 1, changedTicks: 0 });
        expect(effects.alert).toEqual({ stackTicks: 1, changedTicks: 0 });
        expect(effects.staggered).toEqual({ stackTicks: 1, changedTicks: 1 });
        expect(effects.chilled).toEqual({ stackTicks: 0, changedTicks: 0 });
    });

    it('counts an alert that only slows a grazing body as a change, and nothing before the first counted tick', () => {
        const { w, exposure, slots, rally, end } = stage({ from: 1 }, { alertGraze: 0.25, alertBoost: 0 });
        w.spec[slots[0]] = 0;
        raiseOn(w, slots[0], EFFECT.ALERT, 0);
        noteCallMade(exposure, 'alarm', 0);
        noteHearing(exposure, { tick: 0, caller: 0, hearer: 1, kind: 'alarm', starts: true, result: HEARD.GAINED });
        rally(slots[1]);
        end();
        expect(readExposure(exposure)).toMatchObject({
            bodyTicks: 0,
            episodes: NONE,
            calls: { alarm: { calls: 0, listens: 0 } },
        });
        w.outputs.fill(1); // every body holds BITE, and a non-hunter grazes
        end();
        expect(readExposure(exposure).effects.alert).toEqual({ stackTicks: 1, changedTicks: 1 });
    });
});

describe('an attached reducer', () => {
    /**
     * @param {any} w the world
     * @param {any} exposure the reducer
     * @param {number} ticks how many signal phases to run
     * @returns {void}
     */
    function run(w, exposure, ticks) {
        for (let t = 0; t < ticks; t++) {
            w.events.count = 0;
            tick(w);
            stepExposure(exposure, w);
        }
    }

    it('follows a hunt call from its event to the stack, and counts a hearer on a cell edge once a tick', () => {
        const w = pack();
        w.x[1] = 695; // in the hash cells either side of 700
        const exposure = createExposure({ seed: 1 });
        attachExposure(exposure, w);
        hold(w, 0, OUTPUT_INDEX.HUNT);
        run(w, exposure, 3);
        const read = readExposure(exposure);
        expect(read.calls.hunt).toEqual({
            calls: 1,
            listens: 3,
            repeats: 3,
            inRange: 1,
            loud: 1,
            off: 0,
            eligible: 1,
            applied: 1,
            capped: 0,
        });
        expect(read.episodes).toEqual({ ...NONE, stacks: 1, arrivals: 1, open: 1 });
    });

    it('tells an alarm nobody can act on, a call with no strength and a capped raise apart', () => {
        const alarm = pack();
        alarm.spec[0] = 0; // a forager calls, with no threat in view
        const heard = createExposure({ seed: 1 });
        attachExposure(heard, alarm);
        hold(alarm, 0, OUTPUT_INDEX.ALARM);
        run(alarm, heard, 1);
        expect(readExposure(heard).calls.alarm).toMatchObject({ calls: 1, inRange: 1, loud: 1, eligible: 0 });

        const neutral = pack({ rallyThrust: 0, rallyBurn: 0, answeredBite: 0, hoarseFactor: 1 });
        const off = createExposure({ seed: 1 });
        attachExposure(off, neutral);
        hold(neutral, 0, OUTPUT_INDEX.HUNT);
        run(neutral, off, 1);
        expect(readExposure(off).calls.hunt).toMatchObject({ calls: 1, loud: 1, off: 1, eligible: 0 });

        const full = pack({ huntCallCost: 0 });
        const capped = createExposure({ seed: 1 });
        attachExposure(capped, full);
        hold(full, 0, OUTPUT_INDEX.HUNT);
        run(full, capped, 40); // calls on ticks 0, 10, 20 and 30, and the cap is 3
        expect(readExposure(capped).calls.hunt).toMatchObject({ calls: 4, eligible: 4, applied: 3, capped: 1 });
        expect(readExposure(capped).episodes).toEqual({ ...NONE, stacks: 3, arrivals: 1, open: 1 });
    });

    it('reads a dead hunter from its ledger event', () => {
        const { w, exposure, slots, rally } = stage();
        rally(slots[0]);
        const o = pushEvent(w.events, EVENT_TYPE.HUNTER_LEDGER, w.tick);
        w.events.data[o + EVENT.HUNTER_LEDGER.GENOME_ID] = w.genomeId[slots[0]];
        w.events.data[o + EVENT.HUNTER_LEDGER.KILL_ENERGY] = 4;
        freeAgent(w, slots[0]);
        stepExposure(exposure, w);
        expect(readExposure(exposure).episodes).toEqual({ ...NONE, stacks: 1, arrivals: 1, gained: 1 });
    });
});

describe('where the rally fails', () => {
    const read = (/** @type {number} */ eligible, /** @type {number} */ applied, /** @type {number} */ changedTicks) =>
        /** @type {any} */ ({ calls: { hunt: { eligible, applied } }, effects: { rallied: { changedTicks } } });

    it('names the first link that breaks, and tunes nothing', () => {
        expect(weakLink(read(0, 0, 0), -5)).toBe('call availability');
        expect(weakLink(read(3, 0, 0), -5)).toBe('delivery');
        expect(weakLink(read(3, 2, 9), -5)).toBe('role budget');
        expect(weakLink(read(3, 2, 9), 5)).toBe('none');
        expect(weakLink(read(3, 2, 0), -5)).toBe('none');
    });

    it('reads a planted slower hearer as a negative margin, where packGain reads 0', () => {
        const config = preStep5Arena({ rallyThrust: 0.1, rallyBurn: 4, woundThrust: 0.1 });
        const slower = budgetPack(config, MODEL_DEFAULTS, { levels: { rallied: 1, wounded: 3 } });
        expect(slower.packGain).toBe(0);
        expect(signedPack(slower).margin).toBeLessThan(0);
        const rallied = budgetPack(config, MODEL_DEFAULTS);
        expect(signedPack(rallied)).toEqual({ margin: rallied.packGain, energy: rallied.burn });
        expect(rallied.packGain).toBeGreaterThan(0);
    });
});
