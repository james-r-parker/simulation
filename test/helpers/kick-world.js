// The world fields the bite-kick feed reads, for the hand-built worlds of the chase-losers feed tests.

/**
 * @param {Record<string, any>} world a hand-built world of `slots` slots (with `alive`)
 * @param {number} [slots] its slot count
 * @returns {Record<string, any>} the same world, with sizes, genome ids, parents, `lastBiter`, `bittenTimer` and the lanes a bite and a birth read
 */
export function addKickFields(world, slots = 1) {
    const filled = (/** @type {number} */ v) => new Float64Array(slots).fill(v);
    Object.assign(world, {
        size: filled(10),
        genomeId: Float64Array.from({ length: slots }, (_, i) => i + 1),
        parentA: filled(0),
        parentSlotA: filled(0),
        lastBiter: filled(0),
        bittenTimer: new Uint8Array(slots).fill(30),
        lanes: {
            maxEnergy: filled(100),
            kickMultiplier: filled(1),
            biteCost: filled(2),
            childEnergyShare: filled(0.5),
        },
    });
    return world;
}
