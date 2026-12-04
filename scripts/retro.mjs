#!/usr/bin/env node
// The weekly retro (docs/designs/improvement-loop.md, Phase 3): prediction hit rate, gate failure rates and skill
// adherence, written to evals/retros/R<n>.json.
// Usage: npm run retro            writes the next retro (needs `gh`, authenticated)
//        npm run retro -- --due   prints whether the ledger holds 5 entries newer than the newest retro; exits 3 when not
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runMain, parseFlags } from './lib/cli-args.mjs';
import { readJsonNamed } from './lib/read-json.mjs';
import { readLedger } from './lib/ledger.mjs';
import { collectPrs, collectRuns } from './lib/retro-collect.mjs';
import { buildRetro, nextRetroNumber, retroDue } from './lib/retro.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const USAGE = 'usage: retro [--due] [--root <dir>]';
/** Exit code of `--due` when no retro is due. */
export const NOT_DUE = 3;

/**
 * @param {string | undefined} value a flag's value
 * @param {string} flag the flag
 * @returns {string} the value
 * @throws {Error} when it is missing
 */
function needValue(value, flag) {
    if (value === undefined) {
        throw new Error(`${flag} needs a value\n${USAGE}`);
    }
    return value;
}

/**
 * @param {string[]} argv the arguments after the script
 * @returns {{due: boolean, root: string}} the options
 * @throws {Error} on an unknown flag
 */
export function parseArgs(argv) {
    return /** @type {any} */ (
        parseFlags(argv, {
            valueFlags: { '--root': (v, f) => ['root', needValue(v, f)] },
            booleanFlags: { '--due': 'due' },
            defaults: { due: false, root: ROOT },
            usage: USAGE,
        })
    );
}

/**
 * @param {string} dir the retro directory
 * @returns {string[]} the `R<n>.json` file names in it; empty when it does not exist
 */
const retroNames = (dir) => (existsSync(dir) ? readdirSync(dir).filter((n) => /^R\d+\.json$/.test(n)) : []);

/**
 * @typedef {Partial<{gh: (args: string[]) => string, tempDir: () => string, readFile: (path: string) => string,
 *   today: string, print: (line: string) => void}>} Given
 */

/* v8 ignore start -- the real `gh` process; `main` is tested against fakes */
/**
 * @param {string[]} args the `gh` arguments
 * @returns {string} stdout
 * @throws {Error} when `gh` fails
 */
function realGh(args) {
    const done = spawnSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (done.status !== 0) {
        throw new Error(`retro: gh ${args.slice(0, 3).join(' ')} failed: ${done.stderr || done.error?.message}`);
    }
    return done.stdout;
}

/** @returns {Required<Given>} the real `gh`, temp directory, file reader, date and console */
function realGiven() {
    return {
        gh: realGh,
        tempDir: () => mkdtempSync(join(tmpdir(), 'retro-')),
        readFile: (path) => readFileSync(path, 'utf8'),
        today: new Date().toISOString().slice(0, 10),
        print: (line) => console.log(line),
    };
}
/* v8 ignore stop */

/**
 * @param {string[]} argv the arguments
 * @param {Given} [given] `gh`, the temp directory source, the file reader, the date and the output (default: real)
 * @returns {number} the exit code
 */
export function main(argv, given = {}) {
    const { root, due } = parseArgs(argv);
    const { gh, tempDir, readFile, today, print } = { ...realGiven(), ...given };
    const dir = join(root, 'evals', 'retros');
    const names = retroNames(dir);
    const ledger = readLedger(root);
    if (due) {
        const retros = names.map((n) => readJsonNamed(join(dir, n)));
        const state = retroDue(ledger, retros);
        print(`${state.newer} ledger entries newer than E${state.since}: ${state.due ? 'retro due' : 'not due'}`);
        return state.due ? 0 : NOT_DUE;
    }
    const deps = { gh, tempDir, readFile };
    const n = nextRetroNumber(names);
    const retro = buildRetro({ ledger, runs: collectRuns(deps), prs: collectPrs(deps), n, date: today });
    mkdirSync(dir, { recursive: true });
    const path = join(dir, `R${n}.json`);
    writeFileSync(path, `${JSON.stringify(retro, null, 2)}\n`);
    const { missing, runs } = retro.gateFailureRates;
    print(
        `read ${ledger.length} ledger entries, ${runs} check runs (${missing} without a gates artifact), ` +
            `${retro.skillAdherence.measurements.considered} measured phase PRs; wrote ${path}`,
    );
    return 0;
}

/* v8 ignore start -- thin entrypoint; `main` and `runMain` are tested */
await runMain(import.meta.url, () => main(process.argv.slice(2)));
/* v8 ignore stop */
