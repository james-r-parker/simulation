// Runs one seed headless for the chase-losers pass, the same world, policy and observer feed as `runHeadless` of
// `starved-hunters-world.mjs` (a test holds the two to the same world hash), and hands back the policy and the world at the end, so the
// pass can read the live archive's champions.

import { createObserver, observerPhases } from '../../js/evo/observer.js';
import { getPolicy, LIVE_POLICY } from '../../js/evo/policies/index.js';
import { createConfig } from '../../js/sim/config.js';
import { createSimLog } from '../../js/sim/log.js';
import { createRng, fork } from '../../js/sim/rng.js';
import { createWorld } from '../../js/sim/spawn.js';
import { step } from '../../js/sim/step.js';
import { feedPolicy } from './feed-policy.mjs';

/** @typedef {(world: Record<string, any>) => void} WorldHook */
/** @typedef {Readonly<Record<string, (world: any, policy: any) => void>>} Phases phase overrides of `step` */
/**
 * @typedef {object} RunHooks what a reader does in a run
 * @property {WorldHook} onTick called on the world at the start and after each tick
 * @property {WorldHook} afterPhysics called after each physics phase
 * @property {(phases: Phases) => Phases} [wrapPhases] wraps the phase overrides the run steps with; it may not change what the world does
 * @property {(brain: Record<string, any>) => Record<string, any>} [wrapBrain] wraps the policy's brain hooks, under the same rule
 */

/**
 * @param {Phases} phases the observer's phase overrides, which hold the physics phase
 * @param {RunHooks} hooks the reader's hooks
 * @returns {Phases} the overrides with the hooks called at their points
 */
function hookedPhases(phases, hooks) {
    const { physics } = phases;
    const hooked = Object.freeze({
        ...phases,
        physics(/** @type {any} */ world, /** @type {any} */ policy) {
            physics(world, policy);
            hooks.afterPhysics(world);
        },
    });
    return hooks.wrapPhases?.(hooked) ?? hooked;
}

/**
 * @param {{seed: number, ticks: number, configOverrides?: Record<string, any>, policy?: string}} options the run
 * @param {(config: Readonly<Record<string, any>>, observer: Record<string, any>) => RunHooks} start called once with the config and the observer
 * @returns {{world: Record<string, any>, policy: Record<string, any>}} the world and the policy after the last tick
 */
export function runHooked({ seed, ticks, configOverrides = {}, policy = LIVE_POLICY }, start) {
    const config = createConfig({ ...configOverrides, seed });
    const observer = createObserver(config, fork(createRng(config.seed), 'eval'));
    const log = createSimLog(console.error, { level: 'error' });
    const full = getPolicy(policy).create({ config, log, observer });
    const run = { policy: full, observer };
    const hooks = start(config, observer);
    const brain = hooks.wrapBrain?.(full.brain) ?? full.brain;
    const world = createWorld(config, /** @type {any} */ (brain));
    const phases = hookedPhases(observerPhases(observer), hooks);
    feedPolicy(run, world);
    hooks.onTick(world);
    for (let t = 0; t < ticks; t++) {
        step(world, brain, phases);
        feedPolicy(run, world);
        hooks.onTick(world);
    }
    return { world, policy: full };
}
