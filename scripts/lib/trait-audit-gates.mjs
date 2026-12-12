// What `npm run traits -- --audit` knows beyond the lane values (docs/designs/body-genes.md, "Phase 8 - Active menu
// audit"): the gate, cap or unread lane that masks a trait's change, and the costs a body pays for a trait that no
// exponent adds. Both lists are read off the sim's readers, so a changed reader is changed here too.

/** The strengths of the adrenaline effects `nerve` multiplies (`js/sim/effect-list.js`). */
const ADRENALINE_KEYS = ['panicThrust', 'panicBurn', 'rallyThrust', 'rallyBurn', 'alertBoost', 'alertGraze'];

/** The lanes a reader turns into less than the lane holds, by lane: the value the reader takes. */
const READS = {
    // `wasm-sense.js` passes `min(1, max(0, smokeSight - 1))` of a ray through a cloud.
    smokeSight: (/** @type {number} */ value) => Math.min(1, Math.max(0, value - 1)),
};

/**
 * By lane, why the sim does not see it move under this config, or null when it does.
 * @type {Record<string, (config: Readonly<Record<string, any>>) => string | null>}
 */
const SWITCHED = {
    // `rayReachTable` (js/sim/ray-reach.js) reads the spec's `rearVisionShare`, not the lane.
    rearVisionShare: () => 'unread: the ray reach table reads the spec field, not the lane',
    sprintDrain: (config) => (config.sprintStoreEnabled ? null : 'switched off: sprintStoreEnabled is false'),
    sprintRefill: (config) => (config.sprintStoreEnabled ? null : 'switched off: sprintStoreEnabled is false'),
    nerve: (config) =>
        ADRENALINE_KEYS.some((key) => config[key] !== 0) ? null : 'switched off: every adrenaline strength is 0',
    hebbianRate: (config) => (config.hebbianRate > 0 ? null : 'switched off: hebbianRate is 0'),
};

/**
 * @param {string} lane a lane's name
 * @param {{min: number, zero: number, max: number}} values the lane at the gene's two clamp ends and at 0
 * @returns {string[]} a reason for each end at which the lane moves and its reader takes the same value
 */
function clampMasks(lane, values) {
    const read = /** @type {Record<string, (value: number) => number>} */ (READS)[lane];
    if (read === undefined) {
        return [];
    }
    return /** @type {const} */ (['min', 'max'])
        .filter((end) => values[end] !== values.zero && read(values[end]) === read(values.zero))
        .map((end) => `clamp: at the ${end} end the reader takes the same value as at gene 0`);
}

/**
 * @param {{config: Readonly<Record<string, any>>, bases: Record<string, number>, kind: string}} body the config, the
 *   spec's lane bases and the trait's kind
 * @param {{lane: string, min: number, zero: number, max: number}} entry one lane of the trait at the three genes
 * @returns {string[]} every gate, cap or reader that masks a change of the lane, empty when none does
 */
export function masksOf({ config, bases, kind }, entry) {
    const { lane } = entry;
    const out = [];
    if (kind === 'ratio' && bases[lane] === 0) {
        out.push('zero base: a ratio leaves the lane at 0');
    }
    const off = SWITCHED[lane];
    const reason = off?.(config) ?? null;
    if (reason !== null) {
        out.push(reason);
    }
    // `stepTemperature` warms by `min(speed / config.maxVelocity, heatSpeedCap)`: the config key, not the body's cap.
    const heatCeiling = config.maxVelocity * bases.heatSpeedCap;
    if (lane === 'maxVelocity' && Math.max(entry.min, entry.max) > heatCeiling) {
        out.push(`cap (heat only): movement heat stops rising at speed ${heatCeiling}`);
    }
    return [...out, ...clampMasks(lane, entry)];
}

const VISION = ['visionCost', 'extra passive loss above vision ratio 1'];
const HEARING = ['hearingCost', 'standing loss above hearing ratio 1'];
const MOVEMENT = ['movementCost', 'movement cost rises with speed squared'];
const SIZE_LOSS = ['sizeEnergyLoss', 'standing loss times body size'];

/** Per trait: the key and what a body pays through it, with every cost exponent at 0. */
const INDIRECT = {
    size: [SIZE_LOSS],
    vision: [VISION],
    childShare: [['childEnergyShare', "the child's energy is the mother's own"]],
    speed: [MOVEMENT, ['temperatureGainMove', 'movement heat, up to heatSpeedCap']],
    sprintStore: [['sprintCost', 'energy per sprinting tick, paid for longer by a longer burst']],
    fat: [['fatSlowShare', 'thrust and turn slow as the store fills'], SIZE_LOSS],
    hearing: [HEARING],
    nose: [['noseCost', 'standing loss above scent reach ratio 1']],
    eyesOrEars: [VISION, HEARING],
    clearOrSmoke: [VISION],
    agileOrFast: [MOVEMENT, ['turnCost', 'energy per radian turned']],
    wideOrFar: [VISION],
    nerve: [
        ['panicBurn', 'passive cost and heat of a panic, times nerve'],
        ['rallyBurn', 'passive cost and heat of a rally, times nerve'],
        ['shakenTicks', 'ticks shaken after a panic, times nerve'],
    ],
};

/**
 * @param {{config: Readonly<Record<string, any>>, bases: Record<string, number>}} body the config and the spec's bases
 * @param {string} trait the trait's name
 * @returns {{key: string, value: number, note: string}[]} the costs the trait carries through the body's existing
 *   economy, apart from the exponent costs, with each key's value for the spec
 */
export function indirectCosts({ config, bases }, trait) {
    const rows = /** @type {Record<string, string[][]>} */ (INDIRECT)[trait] ?? [];
    return rows.map(([key, note]) => ({ key, value: bases[key] ?? config[key], note }));
}
