// The family trait diagnostic (docs/designs/body-genes.md, "Phase 8 - Active menu audit"): per checkpoint one row per
// living body with the genes its spec's menu expresses, the family medians and spreads within spec and basin, and the
// guard's posture at each threat onset. An offline reader: it reads a world and writes only its own tallies, so no hash
// can move, and nothing in the sim or the eval metrics reads it. The lineage reader (lineage-outcomes.md) joins the rows
// by seed, checkpoint, birth serial (`genomeId`) and spec, and refuses a different `rulesHash`.
//
// A family is a `lineageId`. A trait whose span is 0 for a body's spec is not expressed and has no entry: its gene is no
// phenotype.

import { TRAIT_SLOTS } from '../sim/brain-layout.js';
import { TRAITS, traitRatio } from '../sim/body-traits.js';
import { basinOf } from '../sim/eras.js';
import { EVENT, EVENT_STRIDE, EVENT_TYPE } from '../sim/events.js';
import { isKin } from '../sim/kin.js';
import { SPEC, SPEC_NAMES } from '../sim/specs.js';
import { visionOf } from '../sim/traits.js';

/** The report's schema. */
export const COHORT_SCHEMA = 1;

/**
 * @typedef {object} BodyRow one living body at a checkpoint
 * @property {number} seed the run's seed
 * @property {number} checkpoint the tick read
 * @property {number} basin 0 west, 1 east
 * @property {string} spec the specialisation
 * @property {number} birthSerial the body's `genomeId`
 * @property {number} family its `lineageId`
 * @property {Record<string, {gene: number, expressed: number, span: number | null}>} traits each expressed trait: the
 *   gene, the ratio it gives (the shift of an `offset` trait, the gene of a `raw` one) and the span (null for `raw`)
 */

/**
 * @param {Record<string, any>} world the world
 * @param {number} slot a living body
 * @returns {BodyRow['traits']} the traits its spec's menu expresses
 */
function expressedTraits(world, slot) {
    const { layout, weights, traitSpans } = world;
    const genes = slot * layout.weightCount + layout.traitStart;
    /** @type {BodyRow['traits']} */
    const out = {};
    for (const trait of TRAITS) {
        const raw = trait.kind === 'raw';
        const span = raw ? null : traitSpans[world.spec[slot] * TRAIT_SLOTS + trait.index];
        if (span === 0) {
            continue;
        }
        const gene = weights[genes + trait.index];
        out[trait.name] = { gene, expressed: raw ? gene : traitRatio(trait, gene, Number(span)), span };
    }
    return out;
}

/**
 * @param {Record<string, any>} world the world at a checkpoint
 * @param {{seed: number}} run the run's seed
 * @returns {BodyRow[]} a row per living body, in slot order
 */
export function checkpointRows(world, { seed }) {
    const rows = [];
    for (let slot = 0; slot < world.alive.length; slot++) {
        if (world.alive[slot] === 1) {
            rows.push({
                seed,
                checkpoint: world.tick,
                basin: basinOf(world, world.x[slot]),
                spec: SPEC_NAMES[world.spec[slot]],
                birthSerial: world.genomeId[slot],
                family: world.lineageId[slot],
                traits: expressedTraits(world, slot),
            });
        }
    }
    return rows;
}

const mean = (/** @type {number[]} */ values) => values.reduce((sum, v) => sum + v, 0) / values.length;

/**
 * @param {number[]} values the values
 * @returns {number} the variance over the values, not a sample estimate
 */
const variance = (values) => {
    const centre = mean(values);
    return mean(values.map((v) => (v - centre) * (v - centre)));
};

/**
 * @param {number[]} values the values
 * @returns {number} the middle value, or the mean of the middle two
 */
function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const half = sorted.length >> 1;
    return sorted.length % 2 === 1 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

/**
 * @param {BodyRow[]} rows bodies
 * @param {(row: BodyRow) => unknown} keyOf what to group by
 * @returns {BodyRow[][]} the groups, in first-seen order
 */
function groupBy(rows, keyOf) {
    const groups = new Map();
    for (const row of rows) {
        const key = keyOf(row);
        groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    return [...groups.values()];
}

/**
 * The descriptive control: the same bodies, ordered by birth serial, dealt in turn to the families in id order, each
 * family taking as many as it has.
 * @param {BodyRow[][]} families the families, sorted by id
 * @returns {BodyRow[][]} families of the same sizes with bodies assigned cyclically
 */
export function cyclicFamilies(families) {
    const bodies = families.flat().sort((a, b) => a.birthSerial - b.birthSerial);
    /** @type {BodyRow[][]} */
    const dealt = families.map(() => []);
    let at = 0;
    for (const body of bodies) {
        while (dealt[at % families.length].length >= families[at % families.length].length) {
            at++;
        }
        dealt[at % families.length].push(body);
        at++;
    }
    return dealt;
}

/**
 * @param {BodyRow[][]} families families
 * @param {string} trait a trait each body expresses
 * @returns {number | null} the variance of the family medians of the expressed value, null with one family
 */
function betweenVariance(families, trait) {
    if (families.length < 2) {
        return null;
    }
    return variance(families.map((family) => median(family.map((row) => row.traits[trait].expressed))));
}

/**
 * @param {BodyRow[][]} families families
 * @param {string} trait a trait
 * @param {'gene' | 'expressed'} of which value
 * @returns {number | null} the mean standard deviation inside the families of two or more, null with none
 */
function withinSpread(families, trait, of) {
    const shared = families.filter((family) => family.length > 1);
    if (shared.length === 0) {
        return null;
    }
    return mean(shared.map((family) => Math.sqrt(variance(family.map((row) => row.traits[trait][of])))));
}

/**
 * @param {BodyRow[][]} families the families of one spec, basin and checkpoint, sorted by id
 * @param {string} trait a trait their spec expresses
 */
function traitSummary(families, trait) {
    const { seed, checkpoint, spec, basin } = families[0][0];
    return {
        seed,
        checkpoint,
        spec,
        basin,
        trait,
        families: families.length,
        bodies: families.reduce((n, family) => n + family.length, 0),
        singletons: families.filter((family) => family.length === 1).length,
        familyMedians: families.map((family) => ({
            family: family[0].family,
            bodies: family.length,
            gene: median(family.map((row) => row.traits[trait].gene)),
            expressed: median(family.map((row) => row.traits[trait].expressed)),
        })),
        withinGeneSpread: withinSpread(families, trait, 'gene'),
        withinSpread: withinSpread(families, trait, 'expressed'),
        betweenVariance: betweenVariance(families, trait),
        control: { label: 'descriptive', betweenVariance: betweenVariance(cyclicFamilies(families), trait) },
    };
}

/**
 * @param {BodyRow[]} rows rows of any seeds and checkpoints
 * @returns {ReturnType<typeof traitSummary>[]} per seed, checkpoint, spec, basin and expressed trait: the families and
 *   bodies, each family's medians, the spread inside families (singletons out), the variance between family medians and
 *   that of the cyclic control
 */
export function cohortSummaries(rows) {
    const groups = groupBy(rows, (r) => `${r.seed}|${r.checkpoint}|${r.spec}|${r.basin}`);
    return groups.flatMap((group) => {
        const families = groupBy(group, (r) => r.family).sort((a, b) => a[0].family - b[0].family);
        return Object.keys(group[0].traits).map((trait) => traitSummary(families, trait));
    });
}

/** @returns {{between: number, side: number, unavailable: number}} no encounter yet */
export const createPostureTally = () => ({ between: 0, side: 0, unavailable: 0 });

/** The length of a vector. */
const lengthOf = (/** @type {number} */ x, /** @type {number} */ y) => Math.sqrt(x * x + y * y);

/**
 * @param {Record<string, any>} world the world
 * @param {number} caller the caller's slot
 * @returns {number} the nearest living hunter the caller can see, or -1
 */
function threatOf(world, caller) {
    let nearest = -1;
    let best = visionOf(world, caller);
    for (let slot = 0; slot < world.alive.length; slot++) {
        if (world.alive[slot] === 1 && world.huntBySpec[world.spec[slot]] === 1) {
            const gap = lengthOf(world.x[slot] - world.x[caller], world.y[slot] - world.y[caller]);
            if (gap <= best) {
                nearest = slot;
                best = gap;
            }
        }
    }
    return nearest;
}

/**
 * @param {Record<string, any>} world the world
 * @param {{hunter: number, caller: number}} ends the segment's two bodies, apart from each other
 * @param {number} slot a defender
 * @returns {{distance: number, between: boolean}} its distance from the segment, and whether its centre projects onto it
 *   within one body radius
 */
function fromSegment(world, { hunter, caller }, slot) {
    const { x, y } = world;
    const [dx, dy] = [x[caller] - x[hunter], y[caller] - y[hunter]];
    const along = ((x[slot] - x[hunter]) * dx + (y[slot] - y[hunter]) * dy) / (dx * dx + dy * dy);
    const t = Math.min(1, Math.max(0, along));
    const distance = lengthOf(x[slot] - x[hunter] - t * dx, y[slot] - y[hunter] - t * dy);
    return { distance, between: along >= 0 && along <= 1 && distance <= world.size[slot] };
}

/**
 * @param {Record<string, any>} world the world
 * @param {{hunter: number, caller: number}} ends the segment's two bodies
 * @returns {{distance: number, between: boolean, id: number} | null} the caller's kin defender closest to the segment,
 *   ties to the lower genome id; null with none
 */
function closestGuard(world, ends) {
    let closest = null;
    for (let slot = 0; slot < world.alive.length; slot++) {
        if (world.alive[slot] !== 1 || world.spec[slot] !== SPEC.DEFENDER || !isKin(world, ends.caller, slot)) {
            continue;
        }
        const at = { ...fromSegment(world, ends, slot), id: world.genomeId[slot] };
        if (closest === null || (at.distance - closest.distance || at.id - closest.id) < 0) {
            closest = at;
        }
    }
    return closest;
}

/**
 * The posture of one encounter: that of the caller's kin defender closest to the hunter-to-caller segment.
 * @param {Record<string, any>} world the world
 * @param {number} caller the slot that raised the alarm
 * @returns {'between' | 'side' | 'unavailable' | null} `unavailable` with no hunter in the caller's sight or no kin
 *   defender; null for a zero-length segment, which is no encounter
 */
export function postureOf(world, caller) {
    const hunter = threatOf(world, caller);
    if (hunter < 0) {
        return 'unavailable';
    }
    if (world.x[hunter] === world.x[caller] && world.y[hunter] === world.y[caller]) {
        return null;
    }
    const guard = closestGuard(world, { hunter, caller });
    if (guard === null) {
        return 'unavailable';
    }
    return guard.between ? 'between' : 'side';
}

/**
 * Counts the posture at each alarm of the tick just stepped; call once after every step.
 * @param {ReturnType<typeof createPostureTally>} tally the counts
 * @param {Record<string, any>} world the world
 * @returns {void}
 */
export function notePostures(tally, world) {
    const { data, count } = world.events;
    for (let o = 0; o < count * EVENT_STRIDE; o += EVENT_STRIDE) {
        if (data[o] === EVENT_TYPE.ALARM_CALLED) {
            const posture = postureOf(world, data[o + EVENT.ALARM_CALLED.SLOT]);
            if (posture !== null) {
                tally[posture]++;
            }
        }
    }
}

/**
 * @param {{rulesHash: string, rows: BodyRow[], posture: ReturnType<typeof createPostureTally>}} read the rules the rows
 *   were read under, the checkpoint rows and the posture counts
 */
export function cohortReport({ rulesHash, rows, posture }) {
    return { schema: COHORT_SCHEMA, rulesHash, rows, cohorts: cohortSummaries(rows), posture: { ...posture } };
}
