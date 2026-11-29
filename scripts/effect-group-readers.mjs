#!/usr/bin/env node
// Generates js/sim/effect-group-readers.js from `EFFECTS` in js/sim/effect-list.js and the lanes of each group
// (`GROUP_LANES` in js/sim/effect-group.js; docs/designs/status-effects.md, Phase 5, T32): for each of `MOTION`, `COST`
// and `HEAT`, a reader that reads in place every effect a rule of the group's lanes can name, each behind the group's
// `on` flag for the current config. Where `foldGroup` looped over the config's effects and called `levelOfEffect`, whose
// switch and `LEVEL[0]` store the group paid for each effect, a reader here calls each effect's level reader at a static
// site. The list is the source; never hand-edit the module.
//
// Usage:
//   node scripts/effect-group-readers.mjs            # print the module to stdout
//   node scripts/effect-group-readers.mjs --write    # (re)write js/sim/effect-group-readers.js
//   node scripts/effect-group-readers.mjs --check    # exit 1 if the committed module differs from the list
import { fileURLToPath } from 'node:url';
import { EFFECTS } from '../js/sim/effect-list.js';
import { GROUP, GROUP_LANES } from '../js/sim/effect-group.js';
import { BAND_EFFECTS } from '../js/sim/effect-levels.js';
import { LANE_ID } from '../js/sim/effect-refs.js';
import { runGeneratedDoc } from './lib/generated-doc.mjs';

const MODULE_PATH = fileURLToPath(new URL('../js/sim/effect-group-readers.js', import.meta.url));

/** The effects a part reads: each is one `if`, so a part stays under the lint's complexity bar of 10. */
export const EFFECTS_PER_PART = 8;

/** The group names, by `GROUP` code, as they name the generated functions. */
const NAMES = Object.freeze(['motion', 'cost', 'heat']);

/**
 * @param {readonly import('../js/sim/effects.js').Effect[]} list the effects
 * @param {number} code a `GROUP` code
 * @returns {number[]} the indices of the effects a rule of the group's lanes can name, in list order
 */
export function effectsOfGroup(list, code) {
    const lanes = GROUP_LANES[code];
    return list.flatMap((effect, e) =>
        effect.scales.some((rule) => lanes.includes(/** @type {Record<string, number>} */ (LANE_ID)[rule.lane]))
            ? [e]
            : [],
    );
}

/**
 * @param {readonly import('../js/sim/effects.js').Effect[]} list the effects
 * @param {number} e an effect's index
 * @returns {string} the name of the function that reads the effect
 */
function readerName(list, e) {
    return `read${list[e].name[0].toUpperCase()}${list[e].name.slice(1)}`;
}

/**
 * @param {readonly import('../js/sim/effects.js').Effect[]} list the effects
 * @param {number} e an effect's index
 * @returns {string[]} one function that reads the effect's level into `levels[e]` and returns its size
 */
function renderEffect(list, e) {
    const effect = list[e];
    /** @type {string[]} */
    let body;
    if (effect.level === 'stacks') {
        const row = list.slice(0, e).filter((other) => other.level === 'stacks').length;
        body = [`const v = world.effectStacks[${row}][slot];`, `levels[${e}] = v;`, 'return Math.abs(v);'];
    } else {
        const name = /** @type {Function} */ (effect.read).name;
        body =
            effect.level === 'share'
                ? [`${name}(world, slot);`, `levels[${e}] = SHARE[0];`, 'return Math.abs(SHARE[0]);']
                : [`const v = ${name}(world, slot);`, `levels[${e}] = v;`, 'return Math.abs(v);'];
    }
    return [
        '/**',
        ' * @param {any} world the world',
        ' * @param {number} slot the agent slot',
        " * @param {Float64Array} levels the group's level row",
        ` * @returns {number} the size of \`${effect.name}\`'s level, left in \`levels[${e}]\``,
        ' */',
        `function ${readerName(list, e)}(world, slot, levels) {`,
        ...body.map((line) => `    ${line}`),
        '}',
        '',
    ];
}

/**
 * @param {string} name the function's name
 * @param {string} what what it reads, for its doc
 * @param {string[]} body the statements after the common head
 * @returns {string[]} one function, ending with a blank line
 */
function renderFunction(name, what, body) {
    return [
        '/**',
        ` * ${what}`,
        ' * @param {any} world the world',
        ' * @param {number} slot the agent slot',
        ' * @param {import("./effect-group.js").Group} group the group',
        ' * @returns {number} the sum of the sizes of the levels read: 0 exactly when each is 0',
        ' */',
        `function ${name}(world, slot, group) {`,
        '    const { on, levels } = group;',
        '    let any = 0;',
        ...body,
        '    return any;',
        '}',
        '',
    ];
}

/**
 * @param {readonly import('../js/sim/effects.js').Effect[]} list the effects
 * @param {number} e an effect's index
 * @returns {string[]} the guarded read of one effect
 */
function guarded(list, e) {
    return [`    if (on[${e}] !== 0) {`, `        any += ${readerName(list, e)}(world, slot, levels);`, '    }'];
}

/**
 * @param {readonly import('../js/sim/effects.js').Effect[]} list the effects
 * @param {number} code a `GROUP` code
 * @returns {{lines: string[], calls: string[]}} the group's part functions and the calls its reader makes
 */
function renderGroup(list, code) {
    const bandAt = BAND_EFFECTS.map((name) => list.findIndex((effect) => effect.name === name));
    const all = effectsOfGroup(list, code);
    const plain = all.filter((e) => !bandAt.includes(e));
    const banded = all.filter((e) => bandAt.includes(e));
    const lines = [];
    const calls = [];
    for (let first = 0, part = 0; first < plain.length; first += EFFECTS_PER_PART, part++) {
        const name = `${NAMES[code]}${part}`;
        const chunk = plain.slice(first, first + EFFECTS_PER_PART);
        lines.push(
            ...renderFunction(
                name,
                `Reads effects ${chunk.map((e) => list[e].name).join(', ')}.`,
                chunk.flatMap((e) => guarded(list, e)),
            ),
        );
        calls.push(`${name}(world, slot, group)`);
    }
    if (banded.length > 0) {
        const body = banded.flatMap((e) => [
            `    if (on[${e}] !== 0) {`,
            `        // ${list[e].name}`,
            `        levels[${e}] = BAND[${bandAt.indexOf(e)}];`,
            `        any += Math.abs(BAND[${bandAt.indexOf(e)}]);`,
            '    }',
        ]);
        lines.push(
            ...renderFunction(`${NAMES[code]}Band`, 'Reads the temperature effects, from one band read.', [
                '    bandLevels(world, slot);',
                ...body,
            ]),
        );
    }
    return { lines, calls };
}

/**
 * @param {readonly import('../js/sim/effects.js').Effect[]} list the effects
 * @param {number} code a `GROUP` code
 * @returns {string[]} the group's parts and its exported reader
 */
function renderReader(list, code) {
    const { lines, calls } = renderGroup(list, code);
    const hasBand = effectsOfGroup(list, code).some((e) => BAND_EFFECTS.includes(list[e].name));
    const name = NAMES[code];
    const body = ['    let any = 0;', ...calls.map((call) => `    any += ${call};`)];
    if (hasBand) {
        body.push('    if (group.banded) {', `        any += ${name}Band(world, slot, group);`, '    }');
    }
    lines.push(
        '/**',
        ` * Reads, into the group's level row, the level of every effect a rule of the ${name} lanes names at this config.`,
        ' * @param {any} world the world',
        ' * @param {number} slot the agent slot',
        ' * @param {import("./effect-group.js").Group} group the group',
        ' * @returns {number} 0 when every level read is 0, else not 0',
        ' */',
        `export function read${name[0].toUpperCase()}${name.slice(1)}(world, slot, group) {`,
        ...body,
        '    return any;',
        '}',
        '',
    );
    return lines;
}

/**
 * @param {readonly import('../js/sim/effects.js').Effect[]} [list] the effects (`EFFECTS` by default)
 * @returns {string} the source of js/sim/effect-group-readers.js
 */
export function renderGroupReaders(list = EFFECTS) {
    const used = Object.values(GROUP)
        .flatMap((code) => effectsOfGroup(list, code))
        .map((e) => list[e]);
    const readers = [
        ...new Set(
            used
                .filter((e) => e.level !== 'stacks' && !BAND_EFFECTS.includes(e.name))
                .map((e) => /** @type {Function} */ (e.read).name),
        ),
    ].sort();
    const out = [
        '// Generated by `node scripts/effect-group-readers.mjs --write` from `EFFECTS` in js/sim/effect-list.js - do not hand-edit.',
        '// One reader for each group of lanes (`GROUP` in effect-group.js): it reads in place the level of every effect a rule of',
        "// the group's lanes can name, each behind the group's `on` flag for the world's config, and leaves it in `group.levels`.",
        '',
        "import { SHARE } from './effect-refs.js';",
        'import {',
        '    BAND,',
        '    bandLevels,',
        ...readers.map((name) => `    ${name},`),
        "} from './effect-levels.js';",
        '',
    ];
    const bandAt = BAND_EFFECTS.map((name) => list.findIndex((effect) => effect.name === name));
    for (const e of new Set(used.map((effect) => list.indexOf(effect))).values()) {
        if (!bandAt.includes(e)) {
            out.push(...renderEffect(list, e));
        }
    }
    for (const code of Object.values(GROUP)) {
        out.push(...renderReader(list, code));
    }
    out.push(
        "/** Each group's reader, by `GROUP` code. */",
        'export const GROUP_READERS = Object.freeze([readMotion, readCost, readHeat]);',
        '',
    );
    return out.join('\n');
}

/**
 * @param {string[]} args the command-line arguments
 * @returns {number} the exit code
 */
export function main(args) {
    return runGeneratedDoc(args, {
        path: MODULE_PATH,
        markdown: renderGroupReaders(),
        file: 'js/sim/effect-group-readers.js',
        command: 'node scripts/effect-group-readers.mjs',
    });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    process.exitCode = main(process.argv.slice(2));
}
