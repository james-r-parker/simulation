// The contract of the binding table (`scene-evidence.js`): what a malformed or missing binding is. Pure.

import { WORLD_HEADLINES } from './headlines.js';
import { EVIDENCE_TYPES } from './scene-evidence.js';
import { PRINCIPLE_SCENES, SCENES } from './scenes.js';

/** @typedef {import('./scene-evidence.js').Binding} Binding */
/** @typedef {Readonly<Record<string, import('./entry.js').MetricEntry>>} Registry */
/** @typedef {{ scene: string, metric: string, reason: string }} Problem */
/**
 * @typedef {object} Tables the three binding tables
 * @property {readonly Readonly<Binding>[]} scenes one per scene and metric pair
 * @property {Readonly<Record<string, import('./scene-evidence.js').Gap>>} gaps the scenes with no verified headline
 * @property {readonly Readonly<Binding>[]} world the world headlines
 */

const FIELDS = /** @type {const} */ (['scope', 'inclusion', 'denominator', 'limitation']);

/**
 * @param {Readonly<Binding>} b a binding
 * @param {Registry} metrics the registry
 * @returns {string | null} why its names are wrong
 */
function nameProblem(b, metrics) {
    if (b.scene !== undefined && !SCENES.includes(b.scene)) {
        return 'unknown scene';
    }
    const entry = metrics[b.metric];
    if (entry === undefined) {
        return 'unknown metric';
    }
    if (b.scene === undefined) {
        return entry.headline === 'world' ? null : 'not a world headline';
    }
    return entry.scenes?.includes(b.scene) ? null : 'metric not tagged with the scene';
}

/**
 * @param {Readonly<Binding>} b a binding whose names are right
 * @param {Registry} metrics the registry
 * @returns {string[]} what is wrong with its fields
 */
function fieldProblems(b, metrics) {
    const out = FIELDS.filter((field) => !b[field]).map((field) => `missing ${field}`);
    if (b.unit !== metrics[b.metric].unit) {
        out.push('unit differs from the registry');
    }
    if (!EVIDENCE_TYPES.includes(b.type)) {
        out.push('unknown type');
    }
    return out;
}

/**
 * @param {readonly Readonly<Binding>[]} bindings scene and world bindings
 * @param {Registry} metrics the registry
 * @returns {Problem[]} each binding's problems, a repeated pair among them
 */
function entryProblems(bindings, metrics) {
    const seen = new Set();
    return bindings.flatMap((b) => {
        const scene = b.scene ?? 'World';
        const key = `${scene}|${b.metric}`;
        const repeated = seen.has(key) ? ['duplicate pair'] : [];
        seen.add(key);
        const name = nameProblem(b, metrics);
        const found = name === null ? fieldProblems(b, metrics) : [name];
        return [...repeated, ...found].map((reason) => ({ scene, metric: b.metric, reason }));
    });
}

/**
 * @param {Tables} tables the tables
 * @param {Registry} metrics the registry
 * @returns {Problem[]} each headline with no binding
 */
function unbound({ scenes, world }, metrics) {
    const reason = 'headline without a binding';
    const picked = Object.entries(metrics).flatMap(([metric, entry]) =>
        (entry.headlineScenes ?? []).map((scene) => ({ scene, metric, reason })),
    );
    const missing = picked.filter((p) => !scenes.some((b) => b.scene === p.scene && b.metric === p.metric));
    const worlds = WORLD_HEADLINES.filter((metric) => !world.some((b) => b.metric === metric));
    return [...missing, ...worlds.map((metric) => ({ scene: 'World', metric, reason }))];
}

/**
 * @param {Tables} tables the tables
 * @returns {Problem[]} each gap under an unknown name and each scene with neither a binding nor a gap
 */
function uncovered({ scenes, gaps }) {
    const strays = Object.keys(gaps).filter((scene) => !SCENES.includes(scene));
    const bare = PRINCIPLE_SCENES.filter((s) => !Object.hasOwn(gaps, s) && !scenes.some((b) => b.scene === s));
    return [
        ...strays.map((scene) => ({ scene, metric: '-', reason: 'unknown scene' })),
        ...bare.map((scene) => ({ scene, metric: '-', reason: 'scene without a binding or a gap' })),
    ];
}

/**
 * @param {Tables} tables the tables
 * @param {Registry} metrics the registry
 * @returns {Problem[]} every problem, none for a sound table
 */
export function validateBindings(tables, metrics) {
    return [
        ...entryProblems([...tables.scenes, ...tables.world], metrics),
        ...unbound(tables, metrics),
        ...uncovered(tables),
    ];
}

/**
 * @param {Problem} problem a problem
 * @param {string} report the report being rendered
 * @returns {string} the `evidence.invalid` line a CLI writes to stderr
 */
export function invalidLine({ scene, metric, reason }, report) {
    return `evidence.invalid ${JSON.stringify({ report, scene, metric, reason })}`;
}
