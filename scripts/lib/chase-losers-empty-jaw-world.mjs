// Feeds `chase-losers-empty-jaw.mjs` from a running world, inside the chase-losers pass: each live hunter's tick from burn-in on, keyed by
// genome id (a mother already alive at burn-in is read from there), and at the end of the run the live archive's best hunters on the
// reflex case `strike-in-reach`. It reads what the bite-kick and bite-cost feeds already hold for the tick: the landed bites found and the
// recoil energy before the feed phase. The death tick is not read, as in those feeds.

import { arenaConfig } from '../../js/evo/chase-arena.js';
import { bestElites } from '../../js/evo/champion-export.js';
import { caseNamed } from '../../js/evo/reflex-cases.js';
import { evalCase } from '../../js/evo/reflex-score.js';
import { OUTPUT_COUNT, OUTPUT_INDEX } from '../../js/sim/brain-layout.js';
import { createConfig } from '../../js/sim/config.js';
import { SPEC } from '../../js/sim/specs.js';

/** How many of the archive's best hunters play the reflex case. */
export const CHAMPIONS = 8;
const CASE = 'strike-in-reach';

/** @returns {Map<number, import('./chase-losers-empty-jaw.mjs').JawLife>} an empty feed: the lives by genome id */
export const createJawFeed = () => new Map();

/**
 * Reads a live hunter's tick, after the step.
 * @param {ReturnType<typeof createJawFeed>} feed the feed
 * @param {Record<string, any>} world the world
 * @param {{slot: number, landed: number, recoilBefore: number}} hunter its slot, the landed bites found this tick and its recoil energy before the feed phase
 *   (a newborn's is the slot's last owner's, which can only hide a recoil a newborn cannot have)
 * @returns {void}
 */
export function readJawHunter(feed, world, { slot, landed, recoilBefore }) {
    const id = world.genomeId[slot];
    let life = feed.get(id);
    if (life === undefined) {
        const born = world.tick - world.ageTicks[slot];
        life = {
            id,
            parentA: world.parentA[slot],
            parentB: 0,
            born,
            last: 0,
            ticks: 0,
            blind: 0,
            recoils: 0,
            landed: 0,
        };
        feed.set(id, life);
    }
    const holds = world.outputs[slot * OUTPUT_COUNT + OUTPUT_INDEX.BITE] > 0;
    life.last = world.tick;
    life.ticks += 1;
    life.blind += holds && world.jawsStamp[slot] !== world.tick ? 1 : 0;
    life.recoils += world.recoilEnergyLife[slot] > recoilBefore ? 1 : 0;
    life.landed += landed;
}

/**
 * @param {Record<string, any>} overrides a run's config overrides; an eval report's hold every key, the world's size and population too
 * @returns {Record<string, any>} the same without the keys that empty the arena, which would otherwise be put back over it
 */
function withoutWorldKeys(overrides) {
    const [arena, world] = [arenaConfig(), createConfig({})];
    return Object.fromEntries(Object.entries(overrides).filter(([key]) => arena[key] === world[key]));
}

/**
 * @param {{policy: Record<string, any>, configOverrides?: Record<string, any>}} run the policy after the run and the run's config overrides
 * @returns {import('./chase-losers-empty-jaw.mjs').Strike[]} the BITE share of each of the archive's best hunters on prey in reach and beyond it (none for
 *   a policy with no archive, or an archive with no hunter)
 */
export function championStrikes({ policy, configOverrides = {} }) {
    const elites =
        policy.archive === undefined ? [] : bestElites(policy.archive, { spec: SPEC.PREDATOR, count: CHAMPIONS });
    if (elites.length === 0) {
        return [];
    }
    const subjects = elites.map((elite) => ({
        name: `elite-${elite.id}`,
        id: elite.id,
        weights: Float32Array.from(elite.row),
        act: null,
    }));
    const { scores } = evalCase(caseNamed(CASE), subjects, { config: withoutWorldKeys(configOverrides) });
    return scores.map(({ kinds }, i) => ({
        id: subjects[i].id,
        reach: kinds.reach.biteShare,
        beyond: kinds.beyond.biteShare,
    }));
}
