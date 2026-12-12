// Eval compare: BCa intervals and verdicts between two reports (`npm run eval:compare`).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compareReports, MIN_EFFECT } from '../js/evo/compare.js';
import { formatKeepRule, keepRule } from '../js/evo/keep-rule.js';
import { SHARE_MIN_EFFECT } from '../js/evo/compare-rules.js';
import { canonicalOptions } from '../js/evo/policy-options.js';
import { validateReport } from '../js/evo/report.js';
import { SCENE_BINDINGS, SCENE_GAPS, WORLD_BINDINGS } from '../js/evo/metric-registry/scene-evidence.js';
import { invalidLine, validateBindings } from '../js/evo/metric-registry/scene-evidence-check.js';
import { rulesHash } from '../js/sim/config.js';
import { METRICS } from '../js/evo/metric-registry/index.js';
import { metricsForRole, ROLES } from '../js/evo/metric-registry/roles.js';
import { parseFlags } from './lib/cli-args.mjs';
import { formatEvidence } from './lib/compare-evidence-format.mjs';
import { buildEvidence } from './lib/compare-evidence.mjs';
import { splitHeadlines } from './lib/compare-headlines.mjs';

const USAGE =
    'usage: eval:compare <before.json> <after.json> [--targets <m,...>] [--fail-on-worse] [--allow-config-diff <key,...>] [--allow-seed-diff] [--min-effect <fraction>] [--share-min-effect <fraction>] [--keep-rule] [--role <spec|herd>] [--all] [--json] [--evidence-json <file>]';

/**
 * @param {string | undefined} value a comma-separated list
 * @param {string} flag the flag name
 * @returns {string[]} the non-empty items
 */
function list(value, flag) {
    if (value === undefined) {
        throw new Error(`${flag} needs a comma-separated list\n${USAGE}`);
    }
    return value.split(',').filter((item) => item.length > 0);
}

/**
 * @param {string | undefined} value a fraction
 * @param {string} flag the flag name
 * @returns {number} the number, within 0..1
 */
function fraction(value, flag) {
    const n = value === undefined || value.trim() === '' ? NaN : Number(value);
    if (!(n >= 0 && n <= 1)) {
        throw new Error(`${flag} needs a fraction from 0 to 1, got ${value}\n${USAGE}`);
    }
    return n;
}

/**
 * @param {string | undefined} value a role name
 * @param {string} flag the flag name
 * @returns {string} the role
 */
function roleName(value, flag) {
    if (value === undefined || !ROLES.includes(value)) {
        throw new Error(`${flag} needs one of ${ROLES.join(', ')}, got ${value}\n${USAGE}`);
    }
    return value;
}

/**
 * @param {string | undefined} value a file path
 * @param {string} flag the flag name
 * @returns {string} the path
 */
function filePath(value, flag) {
    if (!value) {
        throw new Error(`${flag} needs a file path\n${USAGE}`);
    }
    return value;
}

/**
 * @param {string} path a metric's power report, from the repo root
 * @returns {import('./lib/compare-evidence.mjs').Provenance | null} how it was run
 */
function powerReference(path) {
    const file = fileURLToPath(new URL(`../${path}`, import.meta.url));
    if (!powerReferences.has(path)) {
        const report = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
        const read = report && {
            rulesHash: rulesHash(report.config),
            ticks: report.ticks,
            floorTrigger: report.config.floorTrigger ?? null,
        };
        powerReferences.set(path, read);
    }
    return powerReferences.get(path) ?? null;
}

/** @type {Map<string, import('./lib/compare-evidence.mjs').Provenance | null>} */
const powerReferences = new Map();

/**
 * @param {{ rows: any[] }} result the comparison
 * @param {string | null} role a role, or `null` for every row
 * @returns {any[]} the rows of the metrics tagged with the role (a parameterised row `<name>.<suffix>` and a checkpoint row `<name>@<tick>` count)
 */
export function roleRows({ rows }, role) {
    if (role === null) {
        return rows;
    }
    const names = metricsForRole(METRICS, role);
    return rows.filter((r) => {
        const base = r.metric.replace(/@.*$/, '');
        return names.some((name) => base === name || base.startsWith(`${name}.`));
    });
}

/**
 * @param {string[]} argv command-line arguments after the script name
 * @returns {{ files: string[], targets: string[], failOnWorse: boolean, allowConfigDiff: string[], allowSeedDiff: boolean, minEffect: number, shareMinEffect: number, keepRule: boolean, json: boolean, role: string | null, all: boolean, evidenceJson?: string }}
 *   parsed options
 */
export function parseArgs(argv) {
    const flagged = argv.filter(
        (arg, i) =>
            arg.startsWith('--') ||
            (i > 0 &&
                /^--(targets|allow-config-diff|min-effect|share-min-effect|role|evidence-json)$/.test(argv[i - 1])),
    );
    const files = argv.filter((arg) => !flagged.includes(arg));
    const opts = parseFlags(flagged, {
        valueFlags: {
            '--targets': (value, flag) => ['targets', list(value, flag)],
            '--allow-config-diff': (value, flag) => ['allowConfigDiff', list(value, flag)],
            '--min-effect': (value, flag) => ['minEffect', fraction(value, flag)],
            '--share-min-effect': (value, flag) => ['shareMinEffect', fraction(value, flag)],
            '--role': (value, flag) => ['role', roleName(value, flag)],
            '--evidence-json': (value, flag) => ['evidenceJson', filePath(value, flag)],
        },
        booleanFlags: {
            '--fail-on-worse': 'failOnWorse',
            '--json': 'json',
            '--keep-rule': 'keepRule',
            '--all': 'all',
            '--allow-seed-diff': 'allowSeedDiff',
        },
        defaults: {
            minEffect: MIN_EFFECT,
            shareMinEffect: SHARE_MIN_EFFECT,
            targets: [],
            allowConfigDiff: [],
            failOnWorse: false,
            keepRule: false,
            all: false,
            json: false,
            role: null,
            allowSeedDiff: false,
        },
        usage: USAGE,
    });
    if (files.length !== 2) {
        throw new Error(`expected two report files, got ${files.length}\n${USAGE}`);
    }
    return /** @type {any} */ ({ ...opts, files });
}

/**
 * @param {number | null} n a number
 * @returns {string} 4 significant digits, or `-` for null
 */
const fmt = (n) => (n === null ? '-' : String(Number(n.toPrecision(4))));

/**
 * @param {number | null} effect a relative change
 * @returns {string} a signed percentage with one decimal, or `-` for null
 */
const pct = (effect) => (effect === null ? '-' : `${effect >= 0 ? '+' : ''}${(effect * 100).toFixed(1)}%`);

/**
 * @param {{ metric: string, note?: string }} row a comparison row
 * @param {readonly string[]} targets the target metric names
 * @returns {string} `*` for a target, then the row's note (`needs 32 seeds`, `null in a seed`), or empty
 */
const marker = ({ metric, note }, targets) => [targets.includes(metric) ? '*' : '', note ?? ''].join(' ').trim();

/**
 * @param {{ rows: any[], level: number, paired: boolean }} result the comparison
 * @param {readonly string[]} targets the target metric names
 * @param {{ note?: boolean }} [options] `note: false` leaves out the unpaired-arms line
 * @returns {string[]} the table lines
 */
export function formatTable({ rows, level, paired }, targets, { note = true } = {}) {
    const head = ['metric', 'before', 'after', 'diff', 'effect', `${Math.round(level * 100)}% interval`, 'verdict', ''];
    const body = rows.map((r) => [
        r.metric,
        fmt(r.before),
        fmt(r.after),
        fmt(r.diff),
        pct(r.effect),
        r.low === null ? '-' : `[${fmt(r.low)}, ${fmt(r.high)}]`,
        r.verdict,
        marker(r, targets),
    ]);
    const widths = head.map((_, c) => Math.max(...[head, ...body].map((line) => line[c].length)));
    const lines = [head, ...body].map((line) =>
        line
            .map((cell, c) => cell.padEnd(widths[c]))
            .join('  ')
            .trimEnd(),
    );
    return paired || !note ? lines : [...lines, 'arms are paired by position, not by seed (--allow-seed-diff)'];
}

/**
 * @param {string} path a report path
 * @returns {Record<string, any>} the parsed, validated report
 */
function loadReport(path) {
    const report = JSON.parse(readFileSync(path, 'utf8'));
    validateReport(report);
    return report;
}

/**
 * @param {{ print: (line: string) => void, error: (line: string) => void }} io the output sinks
 * @param {string} field the refused field
 * @param {string} reason why
 * @returns {2} the exit code
 */
function refuse({ error }, field, reason) {
    error(`CompareRefused ${field}: ${reason}`);
    error(JSON.stringify({ level: 'error', event: 'CompareRefused', field, reason }));
    return 2;
}

/**
 * Policy options are the treatment under test, like the policy name, so differing options are compared, not refused;
 * the output says so.
 * @param {Record<string, any>[]} reports the before and after reports
 * @returns {{ differ: boolean, before: string, after: string }} each report's options (`{}` when it has none)
 */
function optionsOf([before, after]) {
    const [a, b] = [canonicalOptions(before.policyOptions), canonicalOptions(after.policyOptions)];
    return { differ: a !== b, before: a, after: b };
}

/**
 * @param {ReturnType<typeof keepRule> | null} keep the keep-rule result
 * @returns {string[]} its lines, or none
 */
const keepLines = (keep) => (keep ? formatKeepRule(keep) : []);

/**
 * The default text: the headlines and the Targets, the keep rule, then every other metric.
 * @param {ReturnType<typeof compareReports>} result the comparison
 * @param {readonly string[]} targets the target metric names
 * @param {ReturnType<typeof keepRule> | null} keep the keep-rule result
 * @returns {string[]} the lines
 */
function sections(result, targets, keep) {
    const { head, rest } = splitHeadlines(result.rows, targets);
    const table = (/** @type {any[]} */ rows, /** @type {boolean} */ note) =>
        formatTable({ ...result, rows }, targets, { note });
    return [
        'Headlines',
        ...(head.length > 0 ? table(head, rest.length === 0) : ['(none of the headline metrics is in this report)']),
        ...keepLines(keep),
        ...(rest.length > 0 ? ['', 'Other metrics', ...table(rest, true)] : []),
    ];
}

/**
 * @param {{ args: ReturnType<typeof parseArgs>, result: ReturnType<typeof compareReports>, options: ReturnType<typeof optionsOf>,
 *   keep: ReturnType<typeof keepRule> | null }} parts what to print
 * @returns {string} the JSON document, or the table, the keep-rule lines and the policy-options note
 */
function render({ args, result, options, keep }) {
    if (args.json) {
        const extra = keep ? { keepRule: keep } : {};
        return JSON.stringify({ ...result, targets: args.targets, policyOptions: options, ...extra }, null, 2);
    }
    return [
        ...(args.all
            ? [...formatTable(result, args.targets), ...keepLines(keep)]
            : sections(result, args.targets, keep)),
        ...(options.differ ? [`policyOptions differ: before ${options.before}, after ${options.after}`] : []),
    ].join('\n');
}

/**
 * The evidence companion, printed after the text output and written to `--evidence-json`; it reads the comparison and
 * changes nothing in it or in the `--json` document.
 * @param {ReturnType<typeof parseArgs>} args the parsed options
 * @param {{ reports: Record<string, any>[], rows: any[] }} compared the reports and every comparison row
 * @param {(line: string) => void} print the output sink
 * @returns {void}
 */
function companion(args, { reports: [before, after], rows }, print) {
    if (args.json && args.evidenceJson === undefined) {
        return;
    }
    const evidence = buildEvidence(before, after, { rows, reference: powerReference });
    if (args.evidenceJson !== undefined) {
        writeFileSync(args.evidenceJson, `${JSON.stringify(evidence, null, 2)}\n`);
    }
    if (!args.json) {
        print(['', ...formatEvidence(evidence)].join('\n'));
    }
}

/**
 * @param {ReturnType<typeof parseArgs>} args the parsed options
 * @param {{ error: (line: string) => void, bindings: import('../js/evo/metric-registry/scene-evidence-check.js').Tables }} io
 *   the error sink and the binding tables
 * @returns {boolean} whether the binding tables break their contract, each problem written as `evidence.invalid`
 */
function invalidBindings(args, { error, bindings }) {
    const problems = validateBindings(bindings, METRICS);
    problems.forEach((problem) => error(invalidLine(problem, args.files.join(' '))));
    return problems.length > 0;
}

/**
 * @param {ReturnType<typeof parseArgs>} args the parsed options
 * @param {{ print: (line: string) => void, error: (line: string) => void,
 *   bindings: import('../js/evo/metric-registry/scene-evidence-check.js').Tables }} io the output sinks and the binding
 *   tables
 * @returns {number} the exit code
 */
function run(args, { print, error, bindings }) {
    if (invalidBindings(args, { error, bindings })) {
        return 2;
    }
    const reports = args.files.map(loadReport);
    const [before, after] = reports;
    const options = optionsOf(reports);
    const full = compareReports(before, after, {
        minEffect: args.minEffect,
        shareMinEffect: args.shareMinEffect,
        allowConfigDiff: args.allowConfigDiff,
        allowSeedDiff: args.allowSeedDiff,
        log: { log: (level, event, fields) => error(JSON.stringify({ level, event, ...fields })) },
    });
    const result = { ...full, rows: roleRows(full, args.role) };
    const unknown = args.targets.filter((t) => !result.rows.some((r) => r.metric === t));
    if (unknown.length > 0) {
        error(`unknown target metrics: ${unknown.join(', ')}`);
        return 2;
    }
    const keep = args.keepRule ? keepRule(before, after) : null;
    print(render({ args, result, options, keep }));
    companion(args, { reports, rows: full.rows }, print);
    const scope = args.targets.length > 0 ? result.rows.filter((r) => args.targets.includes(r.metric)) : result.rows;
    const worse = scope.some((r) => r.verdict === 'worse') || keep?.worse === true;
    return args.failOnWorse && worse ? 1 : 0;
}

/**
 * @param {string[]} argv command-line arguments after the script name
 * @param {{ print?: (line: string) => void, error?: (line: string) => void,
 *   bindings?: import('../js/evo/metric-registry/scene-evidence-check.js').Tables }} [io] output sinks and the binding
 *   tables
 * @returns {number} the process exit code: 0 ok, 1 a worse verdict under `--fail-on-worse`, 2 refused or bad input
 */
export function main(argv, io = {}) {
    const { print = console.log, error = console.error } = io;
    const { bindings = { scenes: SCENE_BINDINGS, gaps: SCENE_GAPS, world: WORLD_BINDINGS } } = io;
    try {
        return run(parseArgs(argv), { print, error, bindings });
    } catch (err) {
        const e = /** @type {Error & { field?: string }} */ (err);
        if (e.field) {
            return refuse({ print, error }, e.field, e.message);
        }
        error(e.message);
        return 2;
    }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    process.exitCode = main(process.argv.slice(2));
}
