// Hashes a world's state bytes at a checkpoint, in the fixed order of the design doc's hashWorld section.

import { EFFECT_AGENT_ARRAYS, HASHED_AGENT_ARRAYS } from './agent-arrays.js';
import { laneMaxOverSpecs } from './body-lanes.js';
import { socialEffectsOn } from './effect-numbers.js';
import { MYCELIUM_ARRAYS } from './mycelium.js';
import { FLORA_ARRAYS } from './flora-state.js';
import { fnv64Bytes, fnv64Hex, fnv64Init } from './fnv.js';
import { meritSpecs } from './merit-state.js';
import { rewardHashBytes } from './reward-hash.js';
import { DISEASE_AGENT_ARRAYS, DISEASE_STRAIN_ARRAYS } from './disease-state.js';

/** Agent arrays hashed whole, in the World state table order (`HASHED_AGENT_ARRAYS`, from `agentSpecs`); `hidden` is handled separately. */
const AGENT_ARRAYS = HASHED_AGENT_ARRAYS;

/**
 * Merit arrays hashed after the agent arrays, in `meritSpecs` order: the merit and stamp, the parent slots, the
 * food and prey tracker state, the escape episode state and the T22a mark arrays. The scratch and counters
 * (`capSlots`, `capKeys`, `meritTally`) are left out.
 */
const MERIT_ARRAYS = meritSpecs().map(([, name]) => name);

/** Arrays hashed after the merit arrays: food, obstacles, herds, fertile zones, pheromones, then the ledger. */
const FIELD_ARRAYS = [
    'foodAlive',
    'foodX',
    'foodY',
    'foodRadius',
    'foodValue',
    'foodAge',
    'foodOrigin',
    'obsX',
    'obsY',
    'obsRadius',
    'herdAlive',
    'herdGroup',
    'herdX',
    'herdY',
    'herdVx',
    'herdVy',
    'herdAge',
    'herdLife',
    'herdGraze',
    'herdId',
    'herdSeedPatch',
    'herdSeedSerial',
    'herdSeedTicks',
    'herdStore',
    'groupAlarm',
    'groupStay',
    'groupBirthTimer',
    'groupFleeX',
    'groupFleeY',
    'groupPatchWeight',
    'groupPatch',
    'zoneAlive',
    'zoneOrigin',
    'zoneX',
    'zoneY',
    'zoneFertility',
    'zoneInitial',
    'danger',
    'attack',
    'hunt',
    'cloudX',
    'cloudY',
    'cloudTtl',
    'patchX',
    'patchY',
    'patchStock',
    'ledger',
];

/** Hashed after `foodAge`. */
const FOOD_KIND_FIELD = 'foodKind';

/** The drought state, hashed last. */
const ERA_FIELD = 'era';

/** RNG streams hashed by their `s` state, in the design doc's Determinism table order. */
const RNG_STREAMS = ['obstacles', 'spawn', 'brain-init', 'mutation', 'food', 'lifecycle', 'flora', 'herds'];

/** Scalars hashed first, as one `Uint32Array(6)`: tick, nextId, population, foodCount, cloudCount, herdNextId. */
const scalars = new Uint32Array(6);
const scalarBytes = new Uint8Array(scalars.buffer, scalars.byteOffset, scalars.byteLength);
const digest = new Uint32Array(2);

/** The input-activity sample count, hashed with the counts when `weightDecay` is on (the counts hold no total). */
const sampleCount = new Float64Array(1);
const sampleCountBytes = new Uint8Array(sampleCount.buffer, sampleCount.byteOffset, sampleCount.byteLength);

/** Per-world cache of byte views, so a checkpoint allocates nothing after the first call. */
const viewCache = new WeakMap();

/**
 * @param {object} world the world
 * @returns {boolean} whether `hashWorld` has cached byte views of the world's arrays; re-pointing a field after that
 *   would leave the hash reading the old array (`attachWasm` refuses such a world)
 */
export function hasHashViews(world) {
    return viewCache.has(world);
}

/**
 * @param {Record<string, any>} world the world
 * @param {string} name the array's property name
 * @returns {Uint8Array} the raw bytes of the array
 */
function bytesOf(world, name) {
    const arr = world[name];
    if (!ArrayBuffer.isView(arr)) {
        throw new Error(`hashWorld: world.${name} is missing or is not a typed array`);
    }
    return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}

/**
 * @returns {string[]} the field arrays to hash, with `foodKind` after `foodAge`
 */
function fieldNames() {
    const names = FIELD_ARRAYS.slice();
    names.push(ERA_FIELD, ...FLORA_ARRAYS, ...MYCELIUM_ARRAYS);
    const at = names.indexOf('foodAge') + 1;
    return [...names.slice(0, at), FOOD_KIND_FIELD, ...names.slice(at)];
}

/**
 * Builds the byte views for the whole-array part of the hash, once per world.
 * @param {Record<string, any>} world the world
 * @returns {{ agents: Uint8Array[], effects: Uint8Array[], merit: Uint8Array[], hidden: Uint8Array, fastOut: Uint8Array, inputActive: Uint8Array, sex: Uint8Array, birthRing: Uint8Array, disease: Uint8Array[], diseaseRngSource: Uint32Array | null, diseaseRng: Uint8Array | null, sprintStore: Uint8Array | null, restTimer: Uint8Array | null, fields: Uint8Array[], rngSources: Uint32Array[], rngViews: Uint8Array[] }}
 */
function buildViews(world) {
    const { maxAgents } = world.config;
    const hiddenRows = world.hidden.subarray(0, maxAgents * world.layout.hidden);
    return {
        agents: AGENT_ARRAYS.map((name) => bytesOf(world, name)),
        effects: EFFECT_AGENT_ARRAYS.map((name) => bytesOf(world, name)),
        merit: MERIT_ARRAYS.map((name) => bytesOf(world, name)),
        fields: fieldNames().map((name) => bytesOf(world, name)),
        hidden: new Uint8Array(hiddenRows.buffer, hiddenRows.byteOffset, hiddenRows.byteLength),
        fastOut: bytesOf(world, 'fastOut'),
        inputActive: bytesOf(world.inputActivity, 'active'),
        sex: bytesOf(world, 'sex'),
        birthRing: bytesOf(world, 'birthRing'),
        disease: [...DISEASE_AGENT_ARRAYS, ...DISEASE_STRAIN_ARRAYS].map((name) => bytesOf(world, name)),
        diseaseRngSource: null,
        diseaseRng: null,
        sprintStore: world.sprintStore === undefined ? null : bytesOf(world.sprintStore, 'level'),
        restTimer: world.restTimer === undefined ? null : bytesOf(world, 'restTimer'),
        rngSources: [],
        rngViews: [],
    };
}

/**
 * Returns the cached views, rebuilding the RNG part when a stream's `s` array has been replaced.
 * @param {Record<string, any>} world the world
 * @returns {ReturnType<typeof buildViews>}
 */
function viewsFor(world) {
    let views = viewCache.get(world);
    if (views === undefined) {
        views = buildViews(world);
        viewCache.set(world, views);
    }
    for (let i = 0; i < RNG_STREAMS.length; i++) {
        const s = rngState(world, RNG_STREAMS[i]);
        if (views.rngSources[i] !== s) {
            views.rngSources[i] = s;
            views.rngViews[i] = new Uint8Array(s.buffer, s.byteOffset, s.byteLength);
        }
    }
    return views;
}

/**
 * @param {Record<string, any>} world the world
 * @param {string} name the stream name
 * @returns {Uint32Array} the stream's sfc32 state
 */
function rngState(world, name) {
    const stream = world.rng[name];
    if (stream === undefined || stream === null || !(stream.s instanceof Uint32Array)) {
        throw new Error(`hashWorld: world.rng.${name} is missing; expected the eight named RNG streams`);
    }
    return stream.s;
}

/**
 * Hashes the per-slot state rows that exist only with their feature on: the sprint store (`sprintStoreEnabled`) and the
 * rest timer after a kill (`predatorRestTicks`).
 * @param {ReturnType<typeof buildViews>} views the cached byte views
 * @returns {void}
 */
function hashStateRows(views) {
    if (views.sprintStore !== null) {
        fnv64Bytes(digest, views.sprintStore);
    }
    if (views.restTimer !== null) {
        fnv64Bytes(digest, views.restTimer);
    }
}

/**
 * Hashes the stored effect stacks, `heardFrom` and `ralliedBy`, once a social effect has a strength above 0 (`socialEffectsOn`): while
 * every number is 0 the stacks cannot reach the rest of the world, so a neutral world hashes as it did without them.
 * @param {Record<string, any>} config the world's config
 * @param {ReturnType<typeof buildViews>} views the cached byte views
 * @returns {void}
 */
function hashEffectRows(config, views) {
    if (socialEffectsOn(config)) {
        for (const bytes of views.effects) {
            fnv64Bytes(digest, bytes);
        }
    }
}

/**
 * Hashes the arrays that exist only with their feature on: `fastOut`, the input-activity counts (`weightDecay`), `birthRing`, `sex`, the disease state, the sprint store (`sprintStoreEnabled`), the rest timer (`predatorRestTicks`) and, with a social effect above 0
 * (`socialEffectsOn`), the stored effect stacks, `heardFrom` and `ralliedBy`.
 * @param {Record<string, any>} world the world
 * @param {ReturnType<typeof buildViews>} views the cached byte views
 * @returns {void}
 */
function hashOptionalArrays(world, views) {
    const { config } = world;
    if (config.hebbianRate > 0) {
        fnv64Bytes(digest, views.fastOut);
    }
    for (const reward of rewardHashBytes(world)) {
        fnv64Bytes(digest, reward);
    }
    if (config.weightDecay > 0) {
        sampleCount[0] = world.inputActivity.samples;
        fnv64Bytes(digest, sampleCountBytes);
        fnv64Bytes(digest, views.inputActive);
    }
    if (laneMaxOverSpecs(config, 'maxBirthsPerWindow') > 0) {
        fnv64Bytes(digest, views.birthRing);
    }
    fnv64Bytes(digest, views.sex);
    if (config.diseaseSeedRate > 0) {
        for (const bytes of views.disease) {
            fnv64Bytes(digest, bytes);
        }
        const state = rngState(world, 'disease');
        let bytes = views.diseaseRng;
        if (views.diseaseRngSource !== state || bytes === null) {
            bytes = new Uint8Array(state.buffer, state.byteOffset, state.byteLength);
            views.diseaseRngSource = state;
            views.diseaseRng = bytes;
        }
        fnv64Bytes(digest, bytes);
    }
    hashStateRows(views);
    hashEffectRows(config, views);
}

/**
 * Hashes a world's checkpoint state: scalars, agent arrays (without `inputs`, `outputs` and the scratch hidden row),
 * the merit arrays (`MERIT_ARRAYS`, without the scratch and counters), food, obstacles, herds, zones, pheromones, the
 * ledger and the RNG streams.
 * @param {Record<string, any>} world the world; `world.rng` must hold the eight named streams
 * @returns {string} 16 lowercase hex characters
 * @throws {Error} when `world.rng` is null or a stream is missing
 */
export function hashWorld(world) {
    if (world.rng === null || world.rng === undefined) {
        throw new Error('hashWorld needs the RNG streams: world.rng is null; call createWorld first');
    }
    const views = viewsFor(world);
    scalars[0] = world.tick;
    scalars[1] = world.nextId;
    scalars[2] = world.population;
    scalars[3] = world.foodCount;
    scalars[4] = world.cloudCount;
    scalars[5] = world.herdNextId;
    fnv64Init(digest);
    fnv64Bytes(digest, scalarBytes);
    for (const bytes of views.agents) {
        fnv64Bytes(digest, bytes);
    }
    for (const bytes of views.merit) {
        fnv64Bytes(digest, bytes);
    }
    hashOptionalArrays(world, views);
    fnv64Bytes(digest, views.hidden);
    for (const bytes of views.fields) {
        fnv64Bytes(digest, bytes);
    }
    for (const bytes of views.rngViews) {
        fnv64Bytes(digest, bytes);
    }
    return fnv64Hex(digest);
}
