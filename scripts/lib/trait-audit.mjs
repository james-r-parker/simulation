// The menu audit of `npm run traits -- --audit` (docs/designs/body-genes.md, "Phase 8 - Active menu audit"): for every
// spec and every trait of the registry, what the menu says, each lane the trait or its paired cost moves at gene 0 and
// at both ends of `traitGeneClamp`, and what masks a change. Every point is `applyTraits` on a fresh one-slot body with
// the config's own `spanTable`, so the audit cannot drift from the sim. Reads only: no config, world or RNG changes.

import { laneBases } from '../../js/sim/body-lanes.js';
import { TRAITS, applyTraits, spanTable } from '../../js/sim/body-traits.js';
import { TRAIT_SLOTS } from '../../js/sim/brain-layout.js';
import { rulesHash } from '../../js/sim/config.js';
import { SPEC_NAMES } from '../../js/sim/specs.js';
import { indirectCosts, masksOf } from './trait-audit-gates.mjs';

/** The audit JSON's schema. */
export const AUDIT_SCHEMA = 1;

/** @typedef {Readonly<import('../../js/sim/body-traits.js').Trait>} Trait */

/**
 * @typedef {object} AuditLane one lane a trait moves in one spec
 * @property {string} lane the lane's name
 * @property {'effect' | 'cost'} role whether the trait's gene shifts it or its paired cost moves it
 * @property {string} [exponentKey] a cost lane's config key
 * @property {number} [exponent] its value; 0 is no cost
 * @property {number} base the spec's base
 * @property {number} zero the lane at gene 0
 * @property {number} min the lane at gene `-traitGeneClamp`
 * @property {number} max the lane at gene `+traitGeneClamp`
 * @property {{min: number, max: number}} delta each end less the value at gene 0
 */

/**
 * @typedef {object} AuditRow one trait in one spec
 * @property {string} spec the specialisation
 * @property {string} trait the trait
 * @property {'disabled' | 'raw' | 'fixed by class' | 'varying' | 'varying, no lane delta'} status `disabled`: no
 *   spec's menu varies it; `fixed by class`: this spec's span is 0 and another's is not
 * @property {boolean} raw whether the reader takes the gene itself, so no span and no lane
 * @property {number | null} span the spec's span, null for a raw trait
 * @property {AuditLane[]} lanes the effect lanes then the cost lanes
 * @property {{key: string, value: number, note: string}[]} indirect costs no exponent adds
 */

/**
 * @typedef {object} MaskedEvent a change the sim does not see
 * @property {'trait.masked'} event the event's name
 * @property {string} spec the specialisation
 * @property {string} trait the trait
 * @property {string} lane the lane
 * @property {string} reason the gate, cap or reader that masks it
 */

/**
 * @typedef {object} AuditContext
 * @property {Readonly<Record<string, any>>} config the validated config
 * @property {Float64Array} spans the config's `spanTable`
 * @property {number} spec the spec index
 * @property {Record<string, number>} bases the spec's lane bases
 */

/**
 * @param {AuditContext} context the config and the spec
 * @param {Trait} trait the only trait applied
 * @param {number} gene its gene
 * @returns {Record<string, number>} every lane of a fresh body of the spec
 */
function lanesAt({ config, spans, spec, bases }, trait, gene) {
    const lanes = Object.fromEntries(Object.entries(bases).map(([name, value]) => [name, Float64Array.of(value)]));
    const weights = new Float64Array(TRAIT_SLOTS);
    weights[trait.index] = gene;
    const layout = { weightCount: TRAIT_SLOTS, traitStart: 0 };
    applyTraits({ lanes, config, layout, weights, traitSpans: spans, spec: [spec] }, 0, [trait]);
    return Object.fromEntries(Object.entries(lanes).map(([name, array]) => [name, array[0]]));
}

/**
 * @param {AuditContext} context the config and the spec
 * @param {Trait} trait a trait
 * @returns {AuditLane[]} its effect lanes then its cost lanes at the three genes; none for a raw trait
 */
function auditLanes(context, trait) {
    if (trait.kind === 'raw') {
        return [];
    }
    const { config, bases } = context;
    const clamp = config.traitGeneClamp;
    const [min, zero, max] = [-clamp, 0, clamp].map((gene) => lanesAt(context, trait, gene));
    const row = (/** @type {string} */ lane) => ({
        base: bases[lane],
        zero: zero[lane],
        min: min[lane],
        max: max[lane],
        delta: { min: min[lane] - zero[lane], max: max[lane] - zero[lane] },
    });
    return [
        ...trait.effects.map(({ lane }) => ({ lane, role: /** @type {const} */ ('effect'), ...row(lane) })),
        ...trait.costs.map(({ lane, exponentKey }) => ({
            lane,
            role: /** @type {const} */ ('cost'),
            exponentKey,
            exponent: config[exponentKey],
            ...row(lane),
        })),
    ];
}

/**
 * @param {AuditContext} context the config and the spec
 * @param {Trait} trait a trait
 * @param {AuditLane[]} lanes its lanes
 * @returns {AuditRow['status']}
 */
function statusOf({ config, spans, spec }, trait, lanes) {
    if (trait.kind === 'raw') {
        return 'raw';
    }
    if (spans[spec * TRAIT_SLOTS + trait.index] === 0) {
        const varies = SPEC_NAMES.some((name) => config.specialisations[name].genes[trait.name] !== 0);
        return varies ? 'fixed by class' : 'disabled';
    }
    const moved = lanes.some((entry) => entry.role === 'effect' && (entry.delta.min !== 0 || entry.delta.max !== 0));
    return moved ? 'varying' : 'varying, no lane delta';
}

/**
 * @param {AuditContext} context the config and the spec
 * @param {Trait} trait a trait
 * @param {AuditLane[]} lanes its lanes
 * @returns {MaskedEvent[]} one event per lane and reason; a raw trait is checked on the learning rate it multiplies
 */
function maskedEvents(context, trait, lanes) {
    const { bases, spec } = context;
    const entries =
        trait.kind === 'raw'
            ? [{ lane: 'hebbianRate', min: bases.hebbianRate, zero: bases.hebbianRate, max: bases.hebbianRate }]
            : lanes;
    const body = { config: context.config, bases, kind: trait.kind };
    return entries.flatMap((entry) =>
        masksOf(body, entry).map((reason) => ({
            event: /** @type {const} */ ('trait.masked'),
            spec: SPEC_NAMES[spec],
            trait: trait.name,
            lane: entry.lane,
            reason,
        })),
    );
}

/**
 * @param {Readonly<Record<string, any>>} config the validated config
 * @returns {{schema: number, rulesHash: string, config: Readonly<Record<string, any>>, geneClamp: number,
 *   rows: AuditRow[], events: MaskedEvent[]}} the audit of every spec's menu, specs then traits in index order
 */
export function auditTraits(config) {
    const spans = spanTable(config);
    /** @type {AuditRow[]} */
    const rows = [];
    /** @type {MaskedEvent[]} */
    const events = [];
    SPEC_NAMES.forEach((specName, spec) => {
        const context = { config, spans, spec, bases: laneBases(config, specName) };
        for (const trait of TRAITS) {
            const lanes = auditLanes(context, trait);
            const raw = trait.kind === 'raw';
            rows.push({
                spec: specName,
                trait: trait.name,
                status: statusOf(context, trait, lanes),
                raw,
                span: raw ? null : spans[spec * TRAIT_SLOTS + trait.index],
                lanes,
                indirect: indirectCosts(context, trait.name),
            });
            events.push(...maskedEvents(context, trait, lanes));
        }
    });
    return {
        schema: AUDIT_SCHEMA,
        rulesHash: rulesHash(config),
        config,
        geneClamp: config.traitGeneClamp,
        rows,
        events,
    };
}
