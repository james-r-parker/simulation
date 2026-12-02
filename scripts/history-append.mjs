#!/usr/bin/env node
// Appends one eval report to the nightly history (docs/designs/improvement-loop.md, Phase 1).
// Usage: node scripts/history-append.mjs --report <report.json> [--history evals/history.jsonl] [--date YYYY-MM-DD]
//        node scripts/history-append.mjs --check --sha <sha> --policy <name> --seeds <n> [--history <file>]
// --check exits 0 when the run is still to make and 3 when the history already holds that sha, policy and seed count.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { alreadyRecorded, appendLine, historyLine, parseHistory } from './lib/history.mjs';

const USAGE =
    'usage: history-append --report <report.json> [--history <file>] [--date YYYY-MM-DD]\n' +
    '       history-append --check --sha <sha> --policy <name> --seeds <n> [--history <file>]';
/** Exit code of `--check` when the run is already recorded. */
export const RECORDED = 3;

/**
 * @param {string[]} argv the arguments after the script
 * @returns {{report?: string, history: string, date?: string, check: boolean, sha?: string, policy?: string,
 *   seeds?: number}} the options
 * @throws {Error} on an unknown flag or a missing value
 */
export function parseArgs(argv) {
    /** @type {Record<string, any>} */
    const out = { history: 'evals/history.jsonl', check: false };
    const valued = {
        '--report': 'report',
        '--history': 'history',
        '--date': 'date',
        '--sha': 'sha',
        '--policy': 'policy',
        '--seeds': 'seeds',
    };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--check') {
            out.check = true;
        } else if (Object.hasOwn(valued, arg) && argv[i + 1] !== undefined) {
            out[/** @type {Record<string, string>} */ (valued)[arg]] = argv[(i += 1)];
        } else {
            throw new Error(`history-append: unknown or incomplete argument ${arg}\n${USAGE}`);
        }
    }
    if (out.seeds !== undefined) {
        out.seeds = Number(out.seeds);
    }
    return /** @type {any} */ (out);
}

/** The console and today's UTC date. */
const CONSOLE_IO = {
    print: (/** @type {string} */ text) => console.log(text),
    today: () => new Date().toISOString().slice(0, 10),
};

/**
 * @param {string} path a file
 * @returns {string} its contents, or '' when it does not exist (the first night)
 */
function readOrEmpty(path) {
    return existsSync(path) ? readFileSync(path, 'utf8') : '';
}

/**
 * @param {ReturnType<typeof parseArgs>} opts the options of a `--check`
 * @param {import('./lib/history.mjs').HistoryLine[]} lines the history
 * @param {(text: string) => void} print the output
 * @returns {number} `RECORDED` when the run is already in the history, else 0
 */
function checkRecorded(opts, lines, print) {
    if (opts.sha === undefined || opts.policy === undefined || !Number.isInteger(opts.seeds)) {
        throw new Error(`history-append: --check needs --sha, --policy and --seeds\n${USAGE}`);
    }
    const done = alreadyRecorded(lines, /** @type {any} */ (opts));
    const state = done ? 'recorded' : 'not recorded';
    print(`${opts.history}: ${lines.length} lines; ${opts.sha} ${opts.policy} ${opts.seeds} seeds ${state}`);
    return done ? RECORDED : 0;
}

/**
 * @param {string[]} argv the arguments
 * @param {{print: (text: string) => void, today: () => string}} [io] output and the date source (default: the console
 *   and today's UTC date)
 * @returns {number} the exit code
 */
export function main(argv, { print, today } = CONSOLE_IO) {
    const opts = parseArgs(argv);
    const text = readOrEmpty(opts.history);
    const lines = parseHistory(text);
    if (opts.check) {
        return checkRecorded(opts, lines, print);
    }
    if (opts.report === undefined) {
        throw new Error(`history-append: --report is required\n${USAGE}`);
    }
    let report;
    try {
        report = JSON.parse(readFileSync(opts.report, 'utf8'));
    } catch (error) {
        throw new Error(`history-append: cannot read ${opts.report}: ${/** @type {Error} */ (error).message}`, {
            cause: error,
        });
    }
    const line = historyLine(report, opts.date ?? today());
    writeFileSync(opts.history, appendLine(text, line));
    print(
        `read ${opts.report} (${line.sha}, ${line.policy}, ${line.seeds} seeds x ${line.ticks} ticks, ` +
            `${Object.keys(line.metrics).length} metrics); wrote line ${lines.length + 1} of ${opts.history}`,
    );
    return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    process.exitCode = main(process.argv.slice(2));
}
