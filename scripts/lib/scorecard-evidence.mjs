// The evidence sections of docs/scene-scorecard.md (docs/designs/scene-evidence.md): what each headline measures and
// does not show, and the readings its required check needs. Formatting only; the tables are in the registry.
import { SCENE_BINDINGS, SCENE_GAPS, WORLD_BINDINGS } from '../../js/evo/metric-registry/scene-evidence.js';
import { PRINCIPLE_SCENES } from '../../js/evo/metric-registry/scenes.js';
import { renderTable } from '../metrics-doc.mjs';

/** @typedef {(values: (number | null)[], pooled?: any) => { mean: number | null }} Read `reading` of the scorecard */
/** @typedef {import('../../js/evo/metric-registry/scene-evidence.js').Companion} Companion */

/**
 * @param {Companion} companion a required reading
 * @param {Record<string, any>} report a report with current metric names
 * @param {Read} read the estimate of a metric's values
 * @returns {string} its estimate with the seeds read, else `unavailable` with the plan that owns it
 */
export function companionCell({ metric, owner }, report, read) {
    if (metric === null) {
        return `unavailable (${owner})`;
    }
    const held = report.metrics[metric];
    if (held === undefined) {
        return 'unavailable (not in this report)';
    }
    const { mean } = read(held.values, held.pooled);
    const seeds = held.values.filter((/** @type {number | null} */ v) => v !== null).length;
    const shown = mean === null ? '-' : String(Number(mean.toPrecision(4)));
    return `\`${metric}\` ${shown}, ${seeds}/${held.values.length} seeds`;
}

/** @returns {string[][]} one row per scene: its binding, or the gap's note */
function meaningRows() {
    return PRINCIPLE_SCENES.map((scene) => {
        const b = SCENE_BINDINGS.find((binding) => binding.scene === scene);
        return b === undefined
            ? [scene, '-', '-', '-', '-', SCENE_GAPS[scene].note]
            : [scene, b.unit, b.scope, b.inclusion, b.denominator, b.limitation];
    });
}

/**
 * @param {Record<string, any>} report a report with current metric names
 * @param {Read} read the estimate of a metric's values
 * @returns {string[][]} one row per companion of a scene or a world headline
 */
function checkRows(report, read) {
    const groups = [
        ...PRINCIPLE_SCENES.map((scene) => ({
            name: scene,
            companions: SCENE_BINDINGS.find((b) => b.scene === scene)?.companions ?? SCENE_GAPS[scene].companions,
        })),
        ...WORLD_BINDINGS.map((b) => ({ name: `\`${b.metric}\``, companions: b.companions })),
    ];
    return groups.flatMap(({ name, companions }) =>
        companions.map((c) => [name, c.label, companionCell(c, report, read)]),
    );
}

/**
 * @param {Record<string, any>} report a report with current metric names
 * @param {Read} read the estimate of a metric's values
 * @returns {string[]} the Markdown lines of the three sections, ending with an empty line's predecessor
 */
export function evidenceSections(report, read) {
    const world = WORLD_BINDINGS.map((b) => [
        `\`${b.metric}\``,
        b.type,
        b.unit,
        b.scope,
        b.inclusion,
        b.denominator,
        b.limitation,
    ]);
    return [
        '## What each headline measures',
        '',
        ...renderTable([['Scene', 'Unit', 'Scope', 'Window', 'Denominator', 'Limitation'], ...meaningRows()]),
        '',
        '## World headlines',
        '',
        ...renderTable([['Metric', 'Evidence', 'Unit', 'Scope', 'Window', 'Denominator', 'Limitation'], ...world]),
        '',
        '## Required checks',
        '',
        'The readings each headline needs beside it. A share is never turned back into a count.',
        '',
        ...renderTable([['Scene or metric', 'Check', 'Reading'], ...checkRows(report, read)]),
    ];
}
