// Validates every record in evals/ledger/ against evals/experiments.schema.json (the `conventions` gate runs it).
// Usage: node scripts/check-experiments.mjs [ledger-dir] [schema.json]
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkCitations } from './lib/experiment-citations.mjs';
import { RECORD_FILE } from './lib/ledger.mjs';
import { validate } from './lib/json-schema-lite.mjs';

const LEDGER = new URL('../evals/ledger/', import.meta.url);
const SCHEMA = new URL('../evals/experiments.schema.json', import.meta.url);
const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

/** The first experiment id that must name committed reports (carrying-capacity.md, C6). */
export const FIRST_REPORT_ID = 151;
/** The first id that must carry `kind` and `outcome` (the backfill of agent-workflow.md, Phase 2 starts here). */
export const FIRST_TYPED_ID = 151;
/** The first id the allocator issues (`scripts/experiment.mjs new`); a record from it on names its `plan`. */
export const FIRST_PLAN_ID = 257;
/** Where the reports a record names must live. */
export const REPORT_DIR = 'evals/decisions/';

/**
 * Formats a schema error, naming the file and the schema path.
 * @param {string} file the record's file name
 * @param {import('./lib/json-schema-lite.mjs').SchemaError} error the error
 * @returns {string} the line
 */
function format(file, error) {
    const at = error.instancePath === '' ? '' : `at ${error.instancePath.slice(1)}: `;
    return `${file}: ${error.schemaPath === '' ? '/' : error.schemaPath}: ${at}${error.message}`;
}

/**
 * @param {string} path a path a record names
 * @param {string} root the repo root
 * @returns {string | null} why the path is not a committed report, null when it is one
 */
function reportProblem(path, root) {
    if (!path.startsWith(REPORT_DIR) || path.split('/').includes('..')) {
        return `${path}: a report lives under ${REPORT_DIR}`;
    }
    const file = resolve(root, path);
    return existsSync(file) && statSync(file).isFile() ? null : `${path}: no such file`;
}

/**
 * Checks that a record from `FIRST_REPORT_ID` on names its reports and that each is a file under `evals/decisions/`.
 * @param {{ id: string, reports?: string[] }} record a record that passed the schema
 * @param {string} file the record's file name
 * @param {string} root the repo root the report paths are relative to
 * @returns {string[]} problems
 */
function checkReports(record, file, root) {
    if (Number(record.id.slice(1)) < FIRST_REPORT_ID) {
        return [];
    }
    const reports = record.reports ?? [];
    /** @type {string[]} */
    const problems = reports.length === 0 ? [`${file}: from E${FIRST_REPORT_ID} on a record names its reports`] : [];
    for (const path of reports) {
        const problem = reportProblem(path, root);
        if (problem !== null) {
            problems.push(`${file}: reports: ${problem}`);
        }
    }
    return problems;
}

/**
 * Checks that a record names the fields its id requires: `kind` and `outcome` from `FIRST_TYPED_ID`, and from
 * `FIRST_PLAN_ID` the `plan` and, for a `compare`, the `verdicts`; and `predictionAt` on any record with `predicted`.
 * @param {{ id: string, kind?: string, verdicts?: object }} record a record that passed the schema
 * @param {string} file the record's file name
 * @returns {string[]} problems
 */
function checkTyped(record, file) {
    const n = Number(record.id.slice(1));
    const fields = [...(n >= FIRST_TYPED_ID ? ['kind', 'outcome'] : []), ...(n >= FIRST_PLAN_ID ? ['plan'] : [])];
    const missing = fields
        .filter((field) => !Object.hasOwn(record, field))
        .map(
            (field) =>
                `${file}: from E${field === 'plan' ? FIRST_PLAN_ID : FIRST_TYPED_ID} on a record names its ${field}`,
        );
    const empty = n >= FIRST_PLAN_ID && record.kind === 'compare' && Object.keys(record.verdicts ?? {}).length === 0;
    const unstamped = Object.hasOwn(record, 'predicted') && !Object.hasOwn(record, 'predictionAt');
    return [
        ...missing,
        ...(empty ? [`${file}: from E${FIRST_PLAN_ID} on a compare record names its verdicts`] : []),
        ...(unstamped ? [`${file}: a record with predicted names its predictionAt`] : []),
    ];
}

/**
 * Validates one record.
 * @param {unknown} record the parsed record
 * @param {Record<string, any>} schema the parsed schema (describes one record)
 * @param {string} file the record's file name, `E<id>.json`
 * @param {string} [root] the repo root the report paths are relative to
 * @returns {string[]} one line per problem; empty when the record is valid
 */
export function checkRecord(record, schema, file, root = REPO_ROOT) {
    const found = validate(schema, record).map((error) => format(file, error));
    if (found.length > 0) {
        return found;
    }
    const entry = /** @type {{ id: string, reports?: string[] }} */ (record);
    const named = `${entry.id}.json`;
    return [
        ...(named === file ? [] : [`${file}: the file name must match the id ${entry.id} (${named})`]),
        ...checkTyped(entry, file),
        ...checkReports(entry, file, root),
    ];
}

/**
 * @param {string} message why a file could not be read
 * @param {string} path the file
 * @returns {string} the problem line
 */
const unreadable = (message, path) => `${path}: ${message}`;

/**
 * @param {string} path a JSON file
 * @returns {{ value?: any, problem?: string }} the parsed value, or why it could not be read
 */
function readJson(path) {
    try {
        return { value: JSON.parse(readFileSync(path, 'utf8')) };
    } catch (error) {
        return { problem: unreadable(error instanceof Error ? error.message : String(error), path) };
    }
}

/**
 * Validates every file in a ledger directory.
 * @param {string} dir the ledger directory
 * @param {Record<string, any>} schema the parsed schema
 * @param {string} [root] the repo root the report paths are relative to
 * @returns {string[]} the problems, sorted by file
 */
export function checkDirectory(dir, schema, root = REPO_ROOT) {
    /** @type {string[]} */
    const problems = [];
    for (const name of readdirSync(dir).sort()) {
        if (!RECORD_FILE.test(name)) {
            problems.push(`${name}: not a record file; a ledger file is named E<id>.json`);
            continue;
        }
        const read = readJson(join(dir, name));
        problems.push(...(read.problem === undefined ? checkRecord(read.value, schema, name, root) : [read.problem]));
    }
    return problems;
}

/**
 * @param {string | URL} path a path or a file URL
 * @returns {string} the path
 */
const toPath = (path) => (path instanceof URL ? fileURLToPath(path) : path);

/**
 * Reads, validates and reports the ledger.
 * @param {string | URL} ledgerDir the ledger directory
 * @param {string | URL} schemaPath the schema file
 * @param {string | null} [citationRoot] the repo root whose docs are checked for ids with no record; the default is the
 *   repo root when `ledgerDir` is the repo's ledger, and no check otherwise
 * @returns {string[]} the problems
 */
export function checkFiles(
    ledgerDir = LEDGER,
    schemaPath = SCHEMA,
    citationRoot = ledgerDir === LEDGER ? REPO_ROOT : null,
) {
    const schema = readJson(toPath(schemaPath));
    const dir = toPath(ledgerDir);
    if (schema.problem !== undefined) {
        return [schema.problem];
    }
    if (!existsSync(dir)) {
        return [unreadable('no such directory', dir)];
    }
    const problems = checkDirectory(dir, schema.value);
    if (citationRoot !== null) {
        const recorded = new Set(
            readdirSync(dir).flatMap((name) => RECORD_FILE.exec(name)?.slice(1, 2).map(Number) ?? []),
        );
        problems.push(...checkCitations(citationRoot, recorded));
    }
    return problems;
}

/* v8 ignore start -- thin CLI; the exported functions are tested */
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [ledgerArg, schemaArg] = process.argv.slice(2);
    const problems = checkFiles(ledgerArg ?? LEDGER, schemaArg ?? SCHEMA);
    for (const problem of problems) {
        console.log(`experiments: ${problem}`);
    }
    process.exitCode = problems.length === 0 ? 0 : 1;
}
/* v8 ignore stop */
