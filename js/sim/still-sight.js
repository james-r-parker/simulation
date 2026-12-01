// Stillness (stillness.md Phase 2): a body that holds still is seen fainter at range, as many predators find prey by
// motion and a still animal against its background is found late. The factor scales the proximity a ray reports for an
// agent body: 1 when the body moves at `stillSpeed` of `maxVelocity` or more, or is nearer than `stillNear`; otherwise
// it falls linearly with speed to `stillFaint` at rest. `stillFaint` 1 is the off state. Pure.

/**
 * @param {number} speedShare the hit body's speed over `maxVelocity`
 * @param {number} proximity the true proximity of the hit, `1 - distance / range`
 * @param {Readonly<Record<string, any>>} config `stillSpeed`, `stillFaint` and `stillNear`
 * @returns {number} the factor in [`stillFaint`, 1] the hit's proximity is multiplied by
 */
export function stillFactor(speedShare, proximity, config) {
    const { stillSpeed, stillFaint, stillNear } = config;
    if (stillFaint === 1 || speedShare >= stillSpeed || proximity >= stillNear) {
        return 1;
    }
    return stillFaint + ((1 - stillFaint) * speedShare) / stillSpeed;
}
