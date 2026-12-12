// The rule helpers config validation uses, and the rules for the world-balance feature keys (satiation, handling,
// food patches, the floor rescue and the Phase 3 biology), each feature off at its default.

/**
 * @typedef {object} Rule
 * @property {'int' | 'num' | 'bool' | 'enum' | 'mutationRate' | 'seasons' | 'specialisations' | 'flora' | 'bodyMap' | 'geneMenu'} type the value type
 * @property {readonly string[]} [values] the allowed strings of an `enum`
 * @property {number} [min] inclusive lower bound
 * @property {number} [gt] exclusive lower bound
 * @property {number} [max] inclusive upper bound
 * @property {number} [lt] exclusive upper bound
 * @property {boolean} [infinite] true when `Infinity` is also a valid value
 */

/**
 * @param {number} min inclusive lower bound
 * @param {number} [max] inclusive upper bound
 * @returns {Rule}
 */
export const int = (min, max = Infinity) => ({ type: 'int', min, max });
/**
 * @param {number} min inclusive lower bound
 * @param {number} [max] inclusive upper bound
 * @returns {Rule}
 */
export const num = (min, max = Infinity) => ({ type: 'num', min, max });
/** @returns {Rule} a finite number above zero */
export const positive = () => ({ type: 'num', gt: 0 });
/** @type {Rule} */
export const BOOL = { type: 'bool' };
/** @type {Rule} */
export const UNIT = num(0, 1);
/** @type {Record<string, Rule>} the world-balance feature keys */
export const FEATURE_RULES = {
    toxinDose: num(0),
    toxinCost: num(0),
    sickDose: positive(),
    sickThrust: UNIT,
    sickDrain: num(0),
    doseDecay: num(0),
    lethalDose: positive(),
    satiationShare: num(0, 1),
    digestTicks: int(0, 30),
    handlingTicks: int(0, 30),
    handlingThrust: num(0, 1),
    carcassShare: num(0, 1),
    carcassFadeTicks: int(1),
    killShare: { type: 'num', min: 0, lt: 1 },
    killGorgeCap: positive(),
    killGorgeShare: UNIT,
    impactDamage: num(0),
    impactDeadband: num(0),
    wallGaps: int(0, 8),
    wallGapWidth: positive(),
    refugeCount: int(0, 32),
    refugeCluster: int(1, 4),
    refugeSizeMax: positive(),
    refugeSenseRange: num(500, 8000),
    coldMarginWidth: num(0),
    specMutationRate: num(0, 1),
    huntUpkeep: num(0),
    alarmThreshold: num(0, 0.95),
    huntCallThreshold: num(0, 0.95),
    floraPatchMax: int(1, 256),
    patchDieTicks: int(1, 2147483647),
    seedBankTicks: int(1, 2147483647),
    sproutRate: UNIT,
    seedStock: UNIT,
    floraMutation: num(0),
    pollenTicks: int(1, 2147483647),
    seedCooldownTicks: int(1, 2147483647),
    seedRadiusScale: positive(),
    foodPatchCount: int(0, 256),
    foodPatchRadius: positive(),
    foodPatchCapacity: positive(),
    foodPatchRegrow: UNIT,
    foodBackgroundShare: UNIT,
    foodRegrowPerArea: num(0),
    eraSeasonTicks: int(1),
    winterRegrow: num(0),
    droughtChance: UNIT,
    hebbianRate: num(0, 1),
    unitKnockoutRate: num(0, 1),
    sprintStoreEnabled: BOOL,
    sprintDrain: { type: 'num', gt: 0, max: 1 },
    sprintRefill: num(0, 1),
    sprintRestThrust: num(0, 1),
    sprintFloor: { type: 'num', gt: 0, max: 1 },
    mutationRate: { type: 'mutationRate' },
    weightDecay: num(0, 0.1),
    traitMutationSigma: num(0),
    traitGeneClamp: { type: 'num', gt: 0, max: 8 },
    turnInertia: { type: 'num', min: 0, lt: 1 },
    sizeTurn: num(0, 4),
    speedHeat: num(0, 4),
    heatSpeedCap: { type: 'num', gt: 0, max: 4 },
    sprintHeat: num(0),
    sprintStoreHeat: num(0, 4),
    fatSlow: num(0, 4),
    burnThrust: num(0, 4),
    hearingCost: num(0),
    noseCost: num(0),
    smokeSightRange: num(0, 4),
    leakGeneStart: num(-4, 4),
    instinctWeight: num(0, 4),
    instinctLastSeen: num(0, 4),
    instinctLastSeenThreat: num(0, 4),
    stillSpeed: num(0.01, 1),
    stillFaint: num(0, 1),
    stillNear: num(0, 1),
    leakMin: { type: 'num', gt: 0, lt: 1 },
    visionCost: num(0),
    birthWindowTicks: int(1),
    maxBirthsPerWindow: int(0, 16),
    capBirthsEnabled: BOOL,
    splitCapMargin: int(0),
    mateDistanceMax: { type: 'num', gt: 0, infinite: true },
    meritMateBonus: num(0),
    meritChildBonus: num(0),
    meritEscapeBonus: num(0),
    meritHalfLife: int(0),
    meritHalf: positive(),
    mateRank: { type: 'enum', values: ['rank', 'offspring'] },
    meritBirthBoost: num(0, 0.5),
    splitDeliberateMin: num(0),
    splitDeliberateShareMin: UNIT,
    splitMaxPerLife: int(0),
    birthReserve: num(0),
    alarmBiteShare: UNIT,
    splitMateScarceTicks: int(0),
    juvenileBurn: UNIT,
    kinPullWeight: num(0, 4),
    juvenileTicks: int(1),
    juvenilePlantShare: UNIT,
    specFlipNoHunt: BOOL,
    territoryRadius: positive(),
    territoryMax: int(0),
    rewardGain: num(0, 10),
    rewardBase: UNIT,
    rewardDecay: UNIT,
    predatorRestTicks: int(0, 65535),
    defenderRepelEnergy: num(0),
    defenderRepelCost: num(0),
    defenderRepelImpulse: num(0),
    coldStackRate: num(0),
    coldStackTicks: int(1),
    coldRecoverTicks: int(1),
    woundThrust: num(0, 1),
    woundTicks: int(1),
    panicThrust: num(0),
    panicBurn: num(0),
    panicTicks: int(1),
    shakenThrust: num(0, 1),
    shakenTicks: int(1),
    hearThreshold: { type: 'num', gt: 0, lt: 1 },
    rallyThrust: num(0),
    rallyBurn: num(0),
    rallyTicks: int(1),
    rallyCreditVersion: int(2, 2),
    answeredBite: num(0),
    answeredTicks: int(1),
    hoarseFactor: num(1),
    hoarseTicks: int(1),
    alertBoost: num(0),
    alertGraze: num(0, 1),
    alertTicks: int(1),
    huddleWarmth: num(0, 1),
    huddleRange: positive(),
    staggerThrust: num(0, 1),
    staggerTicks: int(1),
};
