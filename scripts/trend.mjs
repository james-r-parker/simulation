#!/usr/bin/env node
// The nightly trend check (docs/designs/improvement-loop.md, Phase 1): reads the history, prints each lane's newest
// segment and its flags, and opens or comments on `eval-trend` issues through `gh`.
// Usage: node scripts/trend.mjs [--history evals/history.jsonl] [--dry-run] [--run-url <url>]
// --dry-run prints the flags and the issue actions and calls nothing.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseHistory } from './lib/history.mjs';
import { TREND_LABEL, planIssues } from './lib/trend-issues.mjs';
import { detectTrends } from './lib/trend.mjs';

const USAGE = 'usage: trend [--history <file>] [--dry-run] [--run-url <url>]';

/**
 * @param {string[]} argv the arguments after the script
 * @returns {{history: string, dryRun: boolean, runUrl?: string}} the options
 * @throws {Error} on an unknown flag or a missing value
 */
export function parseArgs(argv) {
    /** @type {{history: string, dryRun: boolean, runUrl?: string}} */
    const out = { history: 'evals/history.jsonl', dryRun: false };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--dry-run') {
            out.dryRun = true;
        } else if ((arg === '--history' || arg === '--run-url') && argv[i + 1] !== undefined) {
            out[arg === '--history' ? 'history' : 'runUrl'] = argv[(i += 1)];
        } else {
            throw new Error(`trend: unknown or incomplete argument ${arg}\n${USAGE}`);
        }
    }
    return out;
}

/**
 * @param {readonly string[]} args the `gh` arguments
 * @returns {string} its stdout
 * @throws {Error} when `gh` fails
 */
function runGh(args) {
    const result = spawnSync('gh', args, { encoding: 'utf8' });
    if (result.status !== 0) {
        throw new Error(`trend: gh ${args.slice(0, 2).join(' ')} failed: ${result.stderr || result.error?.message}`);
    }
    return result.stdout;
}

/**
 * @param {(args: readonly string[]) => string} gh the `gh` runner
 * @returns {import('./lib/trend-issues.mjs').OpenIssue[]} the open trend issues, each with its body and comments
 */
function openIssues(gh) {
    const fields = ['--json', 'number,title,body,comments'];
    const list = JSON.parse(
        gh(['issue', 'list', '--label', TREND_LABEL, '--state', 'open', '--limit', '200', ...fields]),
    );
    return list.map((/** @type {Record<string, any>} */ issue) => ({
        number: issue.number,
        title: issue.title,
        text: [issue.body ?? '', ...(issue.comments ?? []).map((/** @type {{body: string}} */ c) => c.body)].join('\n'),
    }));
}

/**
 * @param {import('./lib/trend.mjs').SegmentResult} result one segment's result
 * @returns {string[]} what to print for it
 */
function describe(result) {
    const head = `${result.segment}: ${result.shas.length} shas, ${result.family.length} decision metrics`;
    if (result.skipped !== null) {
        return [`${head}; skipped: ${result.skipped}`];
    }
    return [
        `${head} at level ${Number(/** @type {number} */ (result.level).toPrecision(4))}; ${result.flags.length} flagged`,
        ...result.flags.map((f) => `  FLAG ${f.metric}: ${f.before.mean} -> ${f.after.mean} (${f.first}..${f.newest})`),
    ];
}

/**
 * @param {string[]} argv the arguments
 * @param {{print: (text: string) => void, gh?: (args: readonly string[]) => string}} io output and the `gh` runner
 * @returns {number} the exit code (0: a flag is a finding, not a failure)
 */
export function main(argv, { print, gh = runGh }) {
    const opts = parseArgs(argv);
    let text;
    try {
        text = readFileSync(opts.history, 'utf8');
    } catch (error) {
        throw new Error(`trend: cannot read ${opts.history}: ${/** @type {Error} */ (error).message}`, {
            cause: error,
        });
    }
    const lines = parseHistory(text);
    const results = detectTrends(lines);
    print(`read ${opts.history}: ${lines.length} lines, ${results.length} segments`);
    results.flatMap(describe).forEach((line) => print(line));
    const flags = results.flatMap((result) => result.flags);
    if (flags.length === 0) {
        return 0;
    }
    const actions = planIssues(flags, opts.dryRun ? [] : openIssues(gh), opts.runUrl);
    for (const action of actions) {
        if (action.kind === 'skip') {
            print(`issue #${action.number} already has this range: ${action.title}`);
        } else if (opts.dryRun) {
            print(`would ${action.kind} ${action.kind === 'create' ? action.title : `#${action.number}`}`);
        } else if (action.kind === 'create') {
            const url = gh(['issue', 'create', '--label', TREND_LABEL, '--title', action.title, '--body', action.body]);
            print(`opened ${url.trim()}`);
        } else {
            gh(['issue', 'comment', String(action.number), '--body', action.body]);
            print(`commented on #${action.number}`);
        }
    }
    return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    try {
        process.exitCode = main(process.argv.slice(2), { print: (text) => console.log(text) });
    } catch (error) {
        console.error(/** @type {Error} */ (error).message);
        process.exitCode = 1;
    }
}
