import { describe, expect, it } from 'vitest';
import { OUTPUT_COUNT, OUTPUT_INDEX } from '../../js/sim/brain-layout.js';
import { stageArena } from '../../js/evo/chase-arena.js';
import { actAll } from '../../js/sim/physics.js';
import { write } from '../../js/evo/scripted-parts.js';
import { carriedTurn } from '../../js/evo/turn-command.js';
import { preStep5Arena } from '../helpers/pre-step5.js';

/** @param {number} inertia @returns {Record<string, any>} a world with one predator at slot 0 */
function world(inertia) {
    return stageArena(preStep5Arena({ turnInertia: inertia }), [{ spec: 1, x: 4000, y: 4000, angle: 0 }]).world;
}

describe('carriedTurn', () => {
    it('is the identity at turnInertia 0, whatever the body carries and even outside [-1, 1]', () => {
        const w = world(0);
        w.turnRate[0] = 0.1;
        for (const wanted of [-3, -0.4, 0, 0.25, 1, 2.5]) {
            expect(carriedTurn(w, 0, wanted)).toBe(wanted);
        }
    });

    it('gives the wanted turn this tick through the sim turn, whatever the body carries (a naive reference: act and read the rate)', () => {
        // the cases where the command is not clamped: a clamped one cannot reach the wanted turn (the next test)
        for (const [inertia, carried] of [
            [0.25, -0.05],
            [0.25, 0],
            [0.25, 0.04],
            [0.5, 0],
            [0.5, 0.04],
            [0.8, 0.04],
        ]) {
            {
                const w = world(inertia);
                actAll(w); // the effect levels the helper reads are those of the tick before
                w.turnRate[0] = carried;
                const wanted = 0.3;
                w.outputs[OUTPUT_INDEX.TURN] = carriedTurn(w, 0, wanted);
                actAll(w);
                // the live turn rate is what the output is a fraction of: wanted x live
                w.outputs[OUTPUT_INDEX.TURN] = 1;
                const live = (() => {
                    const probe = world(0);
                    probe.outputs[OUTPUT_INDEX.TURN] = 1;
                    actAll(probe);
                    return probe.turnRate[0];
                })();
                expect(w.turnRate[0]).toBeCloseTo(wanted * live, 5);
            }
        }
    });

    it('saturates at a full turn when the wanted turn cannot be reached', () => {
        const w = world(0.5);
        expect(carriedTurn(w, 0, 5)).toBe(1);
        expect(carriedTurn(w, 0, -5)).toBe(-1);
    });

    it('is what a scripted brain writes: write holds the turn as given at 0 and the compensated one under inertia', () => {
        const snap = world(0);
        write(snap, 0, 1, 0.3);
        expect(snap.outputs[OUTPUT_COUNT * 0 + OUTPUT_INDEX.TURN]).toBeCloseTo(0.3, 6);
        const lag = world(0.5);
        lag.turnRate[0] = 0.04;
        write(lag, 0, 1, 0.3);
        expect(lag.outputs[OUTPUT_INDEX.TURN]).toBeCloseTo(carriedTurn(lag, 0, 0.3), 6);
        expect(lag.outputs[OUTPUT_INDEX.TURN]).toBeLessThan(0.6);
    });
});

describe('carriedTurn with no live turn rate', () => {
    it('carries nothing when the body cannot turn (a zero lane), so the wanted turn is only rescaled', () => {
        const w = world(0.5);
        w.lanes.maxTurn[0] = 0;
        w.turnRate[0] = 0.04;
        expect(carriedTurn(w, 0, 0.3)).toBeCloseTo(0.6, 12);
    });
});
