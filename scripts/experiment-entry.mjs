#!/usr/bin/env node
// Prints the job outputs of an experiment PR's ledger entry (docs/designs/improvement-loop.md, Phase 1).
// Usage: node scripts/experiment-entry.mjs --base <sha>   (run on the PR's head; append the output to $GITHUB_OUTPUT)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { armsOf, outputLines, pickEntry } from './lib/experiment-pr.mjs';

/**
 * @param {string} base the merge-base sha
 * @returns {string[]} the paths added between it and HEAD
 */
function addedSince(base) {
    const out = execFileSync('git', ['diff', '--name-only', '--diff-filter=A', `${base}...HEAD`], { encoding: 'utf8' });
    return out.split('\n').filter((line) => line !== '');
}

/**
 * @param {string[]} argv the arguments
 * @param {{print: (text: string) => void, added: (base: string) => string[], read: (path: string) => string}} [io]
 *   the output, the added-paths lookup and the file reader (default: the console, git and the file system)
 * @returns {number} the exit code
 * @throws {Error} on a missing `--base`, no single ledger entry, or an unsafe value
 */
export function main(
    argv,
    { print, added, read } = {
        print: (text) => console.log(text),
        added: addedSince,
        read: (path) => readFileSync(path, 'utf8'),
    },
) {
    if (argv[0] !== '--base' || argv[1] === undefined || argv.length !== 2) {
        throw new Error('usage: experiment-entry --base <sha>');
    }
    const path = pickEntry(added(argv[1]));
    print(outputLines(armsOf(JSON.parse(read(path)))));
    return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    process.exitCode = main(process.argv.slice(2));
}
