// What a detector's per-seed values show, before any claim about a scene (docs/designs/scene-evidence.md): whether
// there is anything to read, and which side of 0 the seeds fall. A negative difference is a reading, and a 0 is one
// too. Pure: no clock, no files.

/** A detector null on this share of seeds or more is sparse. */
export const NULL_LIMIT = 0.5;

/** The activity labels, least informative first. */
export const ACTIVITIES = Object.freeze(/** @type {const} */ (['no readable values', 'sparse', 'all zero', 'nonzero']));

/** @typedef {typeof ACTIVITIES[number]} Activity */

/**
 * @typedef {object} SeedCounts
 * @property {number} attempted the seeds run
 * @property {number} read the seeds with a value
 * @property {number} negative values below 0
 * @property {number} zero values of 0
 * @property {number} positive values above 0
 */

/**
 * @param {readonly (number | null)[]} values a metric's per-seed values
 * @returns {SeedCounts} the counts
 */
export function seedCounts(values) {
    const live = /** @type {number[]} */ (values.filter((v) => v !== null));
    return {
        attempted: values.length,
        read: live.length,
        negative: live.filter((v) => v < 0).length,
        zero: live.filter((v) => v === 0).length,
        positive: live.filter((v) => v > 0).length,
    };
}

/**
 * @param {readonly (number | null)[]} values a metric's per-seed values
 * @returns {Activity} `no readable values` when every seed is null, else `sparse` when at least half are, else `all
 *   zero` or `nonzero`
 */
export function detectorActivity(values) {
    const { attempted, read, zero } = seedCounts(values);
    if (read === 0) {
        return 'no readable values';
    }
    if ((attempted - read) / attempted >= NULL_LIMIT) {
        return 'sparse';
    }
    return zero === read ? 'all zero' : 'nonzero';
}

/**
 * @param {number | null} estimate a signed contrast's estimate
 * @returns {'negative' | 'zero' | 'positive' | '-'} its sign, `-` when there is none
 */
export function observedSign(estimate) {
    if (estimate === null) {
        return '-';
    }
    if (estimate === 0) {
        return 'zero';
    }
    return estimate < 0 ? 'negative' : 'positive';
}

/**
 * @param {readonly { status: string, activity: string }[]} detectors the detectors tagged with one scene
 * @returns {Activity | 'no verified detector'} the most informative activity among the verified ones
 */
export function sceneActivity(detectors) {
    const verified = detectors.filter((d) => d.status === 'verified');
    if (verified.length === 0) {
        return 'no verified detector';
    }
    const seen = new Set(verified.map((d) => d.activity));
    return /** @type {Activity} */ ([...ACTIVITIES].reverse().find((activity) => seen.has(activity)));
}
