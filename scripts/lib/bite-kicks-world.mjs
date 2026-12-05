// Feeds `bite-kicks.mjs` from a running world, inside the chase-losers pass (`chase-losers-world.mjs` calls these at the points it
// settles a life). The sim reports no landed bite with its factors, so each is read from outside, without touching `js/sim`:
//  - the bites of a tick: a live victim with `bittenTimer` 1 and its `lastBiter` (as `noteBites` of `scene-approach.js` reads them), and a
//    victim eaten this tick (an `AGENT_DIED` record with cause EATEN, its slot and the killer's genome id in `by`). A victim bitten by
//    two hunters in a tick keeps only the last biter in `lastBiter`, so the other's gain is counted as unattributed.
//  - the factors are the values at the end of the physics phase, just before the feed phase (`afterPhysics` snapshots them), not at the
//    bite: a hunter may eat, or a victim be bitten, earlier in the same feed. The recomputed kick against the kick the ledger booked
//    that tick (`ledgerBiteCost` difference) is the check; the bites that do not match are excluded and counted.
//  - a hunter with several bites in a tick is excluded and counted (its kick and gain cannot be split between its victims).
// Births: the mother is `parentSlotA` of the child (checked against `parentA`); her energy before the gift is her energy after plus the
// child's energy, both read at the end of the birth tick.

import { BITTEN_THIS_TICK } from '../../js/evo/observer-intent-episode.js';
import { DEATH_CAUSE, EVENT, EVENT_STRIDE, EVENT_TYPE, readEvents } from '../../js/sim/events.js';
import { slotOfGenome } from '../../js/sim/merit-state.js';
import { childShareOf } from '../../js/sim/traits.js';
import { addBirth, addBite, createKickReading } from './bite-kicks.mjs';

const SNAPSHOT_FIELDS = Object.freeze([
    'energy',
    'size',
    'maxEnergy',
    'kickMult',
    'biteCost',
    'costLedger',
    'gainLedger',
    'killLedger',
]);

/**
 * @param {Readonly<Record<string, any>>} config the world's config
 * @param {number} burnIn the first birth tick read
 * @returns {Record<string, any>} the feed: the reading, the pre-feed snapshot, the tick's bites per hunter and the per-life state
 */
export function createKickFeed(config, burnIn) {
    const slots = config.maxAgents;
    return {
        burnIn,
        juvenileTicks: config.juvenileTicks,
        ...createKickReading(),
        snap: Object.fromEntries(SNAPSHOT_FIELDS.map((name) => [name, new Float64Array(slots)])),
        count: new Uint8Array(slots),
        victim: new Int32Array(slots),
        born: new Uint8Array(slots),
        read: new Uint8Array(slots),
        hasMother: new Uint8Array(slots),
        motherEnergy: new Float64Array(slots),
        childShare: new Float64Array(slots),
        bites: Array.from({ length: slots }, () => []),
    };
}

/**
 * Snapshots the factors of a bite, called after the physics phase (just before the feed phase).
 * @param {Record<string, any>} f the feed
 * @param {Record<string, any>} world the world
 * @returns {void}
 */
export function snapshotKickFeed(f, world) {
    const { snap } = f;
    snap.energy.set(world.energy);
    snap.size.set(world.size);
    snap.maxEnergy.set(world.lanes.maxEnergy);
    snap.kickMult.set(world.lanes.kickMultiplier);
    snap.biteCost.set(world.lanes.biteCost);
    snap.costLedger.set(world.ledgerBiteCost);
    snap.gainLedger.set(world.ledgerBiteGain);
    snap.killLedger.set(world.ledgerKillEnergy);
}

/** @param {Record<string, any>} f @param {Record<string, any>} world @param {number} genomeId @param {number} victim a landed bite's biter id and victim */
function attribute(f, world, genomeId, victim) {
    const biter = slotOfGenome(world, genomeId);
    if (biter < 0 || world.alive[biter] !== 1) {
        return;
    }
    if (f.count[biter] === 0) {
        f.victim[biter] = victim;
    }
    f.count[biter] += 1;
}

/**
 * Finds the bites of the tick just stepped and the hunter and victim of each, before any slot is settled or recycled.
 * @param {Record<string, any>} f the feed
 * @param {Record<string, any>} world the world, after the step
 * @returns {void}
 */
export function collectBites(f, world) {
    f.count.fill(0);
    for (let victim = 0; victim < world.alive.length; victim++) {
        if (world.alive[victim] === 1 && world.bittenTimer[victim] === BITTEN_THIS_TICK) {
            attribute(f, world, world.lastBiter[victim], victim);
        }
    }
    const d = world.events.data;
    for (let i = 0; i < readEvents(world.events); i++) {
        const o = i * EVENT_STRIDE;
        if (d[o] === EVENT_TYPE.AGENT_DIED && d[o + EVENT.AGENT_DIED.CAUSE] === DEATH_CAUSE.EATEN) {
            attribute(f, world, d[o + EVENT.AGENT_DIED.BY], d[o + EVENT.AGENT_DIED.SLOT]);
        }
    }
}

/**
 * @param {Record<string, any>} f the feed
 * @param {Record<string, any>} world the world
 * @param {{biter: number, victim: number, age: number}} bite the biter's slot, the victim's slot and the biter's age
 * @returns {import('./bite-kicks.mjs').Bite} the bite from the snapshot and the ledger differences over the tick
 */
function biteOf(f, world, { biter, victim, age }) {
    const s = f.snap;
    return {
        age,
        biteCost: s.biteCost[biter],
        biterSize: s.size[biter],
        victimSize: s.size[victim],
        fullness: 0.5 + s.energy[victim] / s.maxEnergy[victim],
        kickMult: s.kickMult[victim],
        kick: world.ledgerBiteCost[biter] - s.costLedger[biter],
        gain: world.ledgerBiteGain[biter] - s.gainLedger[biter] + (world.ledgerKillEnergy[biter] - s.killLedger[biter]),
    };
}

/**
 * Reads a live hunter's bites of the tick, after `collectBites`. A life is read from its first tick after a birth at or after burn-in;
 * bites from `juvenileTicks` of age are dropped.
 * @param {Record<string, any>} f the feed
 * @param {Record<string, any>} world the world
 * @param {number} slot a live hunter's slot
 * @returns {void}
 */
export function readKickHunter(f, world, slot) {
    if (f.born[slot] === 1) {
        f.born[slot] = 0;
        f.read[slot] = 1;
    }
    const age = world.ageTicks[slot];
    if (f.read[slot] !== 1 || age >= f.juvenileTicks) {
        return;
    }
    const seen = f.count[slot];
    if (seen === 1) {
        f.bites[slot].push(biteOf(f, world, { biter: slot, victim: f.victim[slot], age }));
    } else if (seen > 1) {
        f.bites[slot].push({ age, excluded: 'multi' });
    } else if (biteOf(f, world, { biter: slot, victim: slot, age }).gain > 0) {
        f.bites[slot].push({ age, excluded: 'unattributed' });
    }
}

/**
 * Notes a birth: the mother's energy before the gift and her `childShare`, kept for the child's life when it is at or after burn-in.
 * @param {Record<string, any>} f the feed
 * @param {Record<string, any>} world the world
 * @param {number} slot the born slot
 * @returns {void}
 */
export function noteKickBirth(f, world, slot) {
    clearKickSlot(f, slot);
    f.born[slot] = world.tick >= f.burnIn ? 1 : 0;
    const mother = world.parentSlotA[slot];
    if (world.parentA[slot] !== 0 && world.genomeId[mother] === world.parentA[slot]) {
        f.hasMother[slot] = 1;
        f.motherEnergy[slot] = world.energy[mother] + world.energy[slot];
        f.childShare[slot] = childShareOf(world, mother);
    }
}

/**
 * Settles a read life into a group, once.
 * @param {Record<string, any>} f the feed
 * @param {number} slot the settled life's slot
 * @param {'starved' | 'lived'} group where it goes
 * @returns {void}
 */
export function settleKicks(f, slot, group) {
    if (f.read[slot] !== 1) {
        return;
    }
    const into = { group: f[group], check: f.check };
    for (const bite of f.bites[slot]) {
        addBite(into, bite);
    }
    if (f.hasMother[slot] === 1) {
        addBirth(f[group], { motherEnergy: f.motherEnergy[slot], childShare: f.childShare[slot] });
    }
    clearKickSlot(f, slot);
}

/**
 * @param {Record<string, any>} f the feed
 * @param {number} slot a slot whose life ended or began
 * @returns {void}
 */
export function clearKickSlot(f, slot) {
    f.born[slot] = 0;
    f.read[slot] = 0;
    f.hasMother[slot] = 0;
    f.bites[slot].length = 0;
}
