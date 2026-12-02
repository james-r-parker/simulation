// The status of a registry entry and the two bars it rests on. Pure: no clock, no files.

/** Most seeds that may be `null` (share of seeds) for a metric to count as live. */
export const MAX_NULL_SHARE = 0.1;
/** Fewest distinct values a live metric takes over the seeds. */
export const MIN_DISTINCT = 2;
/** Smallest share of a metric's non-null seeds that must differ from its most common value for it to count as live. */
export const MIN_OFF_MODE_SHARE = 0.05;
/** Largest false-positive rate a verdict tolerates. */
export const MAX_FPR = 0.1;
/** Largest detectable change, as a fraction of the reference mean. */
export const MAX_RELATIVE_MDE = 0.2;
/** Largest detectable change for a metric of unit `share`, absolute. */
export const MAX_SHARE_MDE = 0.05;
/** Largest detectable change for a `correlation` or `trend` metric, or one whose mean is near 0, absolute. */
export const MAX_ABSOLUTE_MDE = 0.1;
/** A reference mean within this of 0 uses the absolute bar, for a `signed` metric only (a small positive magnitude keeps the relative bar, metric-noise T16). */
export const NEAR_ZERO_MEAN = 0.01;
/**
 * @param {import('./entry.js').Liveness} liveness the entry's liveness read
 * @returns {boolean} whether the metric is `null` on at most 10% of seeds, takes at least 2 values and differs from its
 *   most common value on at least 5% of its non-null seeds (one odd seed among 128 is not a metric that moves)
 */
export function meetsLivenessBar(liveness) {
    return (
        liveness.nullShare <= MAX_NULL_SHARE &&
        liveness.distinct >= MIN_DISTINCT &&
        liveness.offModeShare >= MIN_OFF_MODE_SHARE
    );
}

/**
 * @param {number} mde the absolute detectable change of a share
 * @param {number} referenceMean its reference mean
 * @param {boolean} flat whether the entry carries `expectedFlat`
 * @returns {{change: number, bar: number}} the absolute change against 0.05, or for a live share whose mean is above 0
 *   and under 0.05 the change over the mean against the relative 0.20 (metric-noise D9)
 */
function shareAgainstBar(mde, referenceMean, flat) {
    const small = !flat && referenceMean > 0 && referenceMean < MAX_SHARE_MDE;
    return small ? { change: mde / referenceMean, bar: MAX_RELATIVE_MDE } : { change: mde, bar: MAX_SHARE_MDE };
}

/**
 * @param {string} unit the entry's unit
 * @param {number} mde the detectable change: absolute for a `share` (T29a), else a fraction of `referenceMean`
 * @param {number} referenceMean the reference mean
 * @param {{signed?: boolean, flat?: boolean}} [flags] the entry's `signed` flag (its seed values go below 0: a
 *   difference, a change, a slope) and whether it carries `expectedFlat`
 * @returns {{change: number, bar: number}} the detectable change in the bar's own terms and the bar for the unit:
 *   absolute 0.05 for `share`, absolute 0.10 (the change is `mde` times the mean) for `correlation`, `trend` or a
 *   `signed` metric whose mean is within 0.01 of 0, else 0.20 (a fraction of the mean). The flag is the entry's, not
 *   the unit's: unit names are shared by signed and unsigned metrics (metric-noise T30). A live share whose mean is
 *   above 0 and under 0.05 reads against the relative 0.20 (the change over the mean): the absolute bar would pass a
 *   change larger than the share itself, and a planted fall below 0 (metric-noise D9, E305)
 */
export function mdeAgainstBar(unit, mde, referenceMean, { signed = false, flat = false } = {}) {
    if (unit === 'share') {
        return shareAgainstBar(mde, referenceMean, flat);
    }
    const signedNearZero = signed && Math.abs(referenceMean) <= NEAR_ZERO_MEAN;
    if (unit === 'correlation' || unit === 'trend' || signedNearZero) {
        return { change: mde * Math.abs(referenceMean), bar: MAX_ABSOLUTE_MDE };
    }
    return { change: mde, bar: MAX_RELATIVE_MDE };
}

/**
 * @param {string} unit the entry's unit
 * @param {number} mde the detectable change (see `mdeAgainstBar`)
 * @param {number} referenceMean the reference mean
 * @param {{signed?: boolean, flat?: boolean}} flags the entry's `signed` flag and whether it carries `expectedFlat`
 * @returns {boolean} whether the detectable change is within the bar for the unit
 */
function mdeWithinBar(unit, mde, referenceMean, flags) {
    const { change, bar } = mdeAgainstBar(unit, mde, referenceMean, flags);
    return change <= bar;
}

/**
 * @param {{unit: string, signed?: boolean, expectedFlat?: string | null, power: import('./entry.js').Power}} entry the
 *   unit, `signed` flag, `expectedFlat` reason and power read of an entry
 * @param {16 | 32 | 64} seeds the seed count per arm
 * @returns {boolean} whether the false-positive rate is at most 0.10 and the detectable change is within the bar for
 *   the unit at that seed count; `false` when either was not measured (`null`, or absent for 64)
 */
export function meetsPowerBar({ unit, signed, expectedFlat, power }, seeds) {
    const reading = { 16: [power.fpr16, power.mde16], 32: [power.fpr32, power.mde32], 64: [power.fpr64, power.mde64] };
    const [fpr = null, mde = null] = reading[seeds];
    if (fpr === null || mde === null) {
        return false;
    }
    const flags = { signed, flat: expectedFlat !== undefined && expectedFlat !== null };
    return fpr <= MAX_FPR && mdeWithinBar(unit, mde, power.referenceMean, flags);
}

/**
 * @param {{unit: string, signed?: boolean, expectedFlat?: string | null, power: import('./entry.js').Power}} entry
 *   the unit, `signed` flag, `expectedFlat` reason and power read of an entry
 * @returns {16 | 32 | 64 | null} the fewest seeds per arm at which the power bar holds, or `null` when none does
 */
export function minSeedsFromPower(entry) {
    return /** @type {const} */ ([16, 32, 64]).find((seeds) => meetsPowerBar(entry, seeds)) ?? null;
}

/**
 * @param {import('./entry.js').MetricEntry} entry a registry entry
 * @returns {'verified' | 'unverified' | 'deprecated'} `deprecated` when `deprecated` is set; `verified` when both
 *   tests are named, liveness meets its bar or `expectedFlat` explains it, `power` is measured, `minSeeds` is not
 *   `null` and `unverifiedWhy` is not set; `unverified` otherwise
 */
export function metricStatus(entry) {
    if (entry.deprecated !== null) {
        return 'deprecated';
    }
    const { tests, liveness, expectedFlat, power, minSeeds, unverifiedWhy } = entry;
    const live = liveness !== null && (expectedFlat !== null || meetsLivenessBar(liveness));
    const tested = tests.arithmetic !== '' && tests.source !== '';
    return tested && live && power !== null && minSeeds !== null && unverifiedWhy === undefined
        ? 'verified'
        : 'unverified';
}

/**
 * A flat metric reads the same on almost every seed at the defaults and says why (`expectedFlat`). It stays `verified`
 * (metric-trust.md), but a plan must not name it as a Target, the keep rule must not guard on it and Phase 5 must not
 * pick it as a headline (metric-noise.md T29).
 *
 * @param {import('./entry.js').MetricEntry} entry a registry entry
 * @returns {boolean} whether the entry has a liveness read that misses `meetsLivenessBar` and carries `expectedFlat`
 */
export function isFlat(entry) {
    return entry.liveness !== null && entry.expectedFlat !== null && !meetsLivenessBar(entry.liveness);
}
