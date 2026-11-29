// The one place a scripted body allows for `turnInertia` (chase-physics): the sim keeps that share of last tick's turn
// (`turnOf` in js/sim/physics.js), so the `TURN` output that gives a wanted turn this tick is the wanted turn less the
// share carried, over the share the output still sets. The oracles and scene brains that steer to a target use it (`steer`);
// a reactive controller (`write` of scripted-parts: turn toward a ray, a circler) holds the turn it gives and the body ramps to it.

import { GROUP, LANE_ID, liveIn } from '../sim/effects.js';

/**
 * @param {Record<string, any>} world the world
 * @param {number} slot the body
 * @returns {number} its live turn rate: the base lane under the effects the sim read for its last tick (the fat factor)
 */
export function liveTurn(world, slot) {
    return liveIn(world, slot, GROUP.MOTION, LANE_ID.maxTurn);
}

/**
 * @param {Record<string, any>} world the world
 * @param {number} slot the steering body
 * @param {number} wanted the `TURN` output that would give the wanted turn from a body with nothing carried (a fraction of
 *   its live turn rate; not clamped)
 * @returns {number} the output to hold: `wanted` itself at `turnInertia` 0 (or none), else the wanted turn less the carried
 *   share, over the share the output sets, clamped to [-1, 1]
 */
export function carriedTurn(world, slot, wanted) {
    const inertia = world.config?.turnInertia;
    if (!inertia) {
        return wanted;
    }
    const live = liveTurn(world, slot);
    const carried = live > 0 ? (inertia * world.turnRate[slot]) / live : 0;
    return Math.max(-1, Math.min(1, (wanted - carried) / (1 - inertia)));
}
