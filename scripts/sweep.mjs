#!/usr/bin/env node
// Config sweep (docs/designs/improvement-loop.md, Phase 2): evaluates the default and each value of one config key on
// seeds 1-16, re-runs the candidates on seeds 17-32 and writes evals/sweeps/<key>-<date>.json.
// Usage: npm run sweep -- --key <k> --values <a,b,...> --primary <metric> [--policy <name>] [--propose]
//        npm run sweep -- --from <sweep.json> --propose      (propose from a sweep file a CI run produced)
// --propose opens a draft PR from main that moves the winner into js/sim/config-defaults.js (see lib/sweep-git.mjs).
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIVE_POLICY } from '../js/evo/policies/index.js';
import { intValue, parseFlags } from './lib/cli-args.mjs';
import { propose } from './lib/sweep-git.mjs';
import { runSweep } from './lib/sweep-run.mjs';
import { parseValue, sweepPath, sweepProblems, SWEEP_SEEDS, SWEEP_TICKS } from './lib/sweep.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const USAGE =
    'usage: sweep --key <k> --values <a,b,...> --primary <metric> [--policy <name>] [--seeds 16] [--ticks <t>] [--workers <n>] [--propose]\n' +
    '       sweep --from <sweep.json> --propose';

/**
 * @param {string | undefined} value a flag value
 * @param {string} flag the flag
 * @returns {string} the value
 * @throws {Error} when it is missing or empty
 */
function text(value, flag) {
    if (value === undefined || value === '') {
        throw new Error(`${flag} needs a value\n${USAGE}`);
    }
    return value;
}

/**
 * @param {string[]} argv the arguments after the script
 * @returns {{key: string, values: import('./lib/sweep.mjs').Value[], primary: string, policy: string, seeds: number,
 *   ticks: number, workers: number | null, propose: boolean, from: string | null}} the options
 * @throws {Error} on an unknown flag, a missing required one or an unparsable value
 */
export function parseArgs(argv) {
    const opts = /** @type {any} */ (
        parseFlags(argv, {
            valueFlags: {
                '--key': (v, f) => ['key', text(v, f)],
                '--values': (v, f) => ['values', text(v, f).split(',').map(parseValue)],
                '--primary': (v, f) => ['primary', text(v, f)],
                '--policy': (v, f) => ['policy', text(v, f)],
                '--from': (v, f) => ['from', text(v, f)],
                '--seeds': (v, f) => ['seeds', intValue(f, v, 1, USAGE)],
                '--ticks': (v, f) => ['ticks', intValue(f, v, 1, USAGE)],
                '--workers': (v, f) => ['workers', intValue(f, v, 1, USAGE)],
            },
            booleanFlags: { '--propose': 'propose' },
            defaults: {
                key: null,
                values: null,
                primary: null,
                policy: LIVE_POLICY,
                seeds: SWEEP_SEEDS,
                ticks: SWEEP_TICKS,
                workers: null,
                propose: false,
                from: null,
            },
            usage: USAGE,
        })
    );
    if (opts.from !== null && !opts.propose) {
        throw new Error(`--from only proposes: add --propose\n${USAGE}`);
    }
    if (opts.from === null && (opts.key === null || opts.values === null || opts.primary === null)) {
        throw new Error(`--key, --values and --primary are required\n${USAGE}`);
    }
    return opts;
}

/* v8 ignore start -- the real git, `gh`, eval and pin processes; `main` is tested against fakes */
/**
 * @param {string[]} args the command
 * @param {string} [cwd] where it runs
 * @returns {string} its stdout
 * @throws {Error} when it fails
 */
function spawnOut(args, cwd = ROOT) {
    const [cmd, ...rest] = args;
    const done = spawnSync(cmd, rest, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (done.status !== 0) {
        throw new Error(`sweep: ${args.slice(0, 3).join(' ')} failed: ${done.stderr || done.error?.message}`);
    }
    return done.stdout;
}

/** @returns {import('./lib/sweep-git.mjs').ProposeDeps} the real git, `gh`, files and pin process */
function realProposeDeps() {
    return {
        git: (args, cwd) => spawnOut(['git', ...args], cwd),
        gh: (args) => spawnOut(['gh', ...args]),
        pin: (root) => JSON.parse(spawnOut(['node', join(ROOT, 'scripts/sweep-pin.mjs'), '--root', root])),
        fs: { read: (path) => readFileSync(path, 'utf8'), write: (path, body) => writeFileSync(path, body) },
        tempDir: () => join(mkdtempSync(join(tmpdir(), 'sweep-')), 'tree'),
        today: new Date().toISOString().slice(0, 10),
        print: (line) => console.log(line),
    };
}

/**
 * @returns {import('./lib/sweep-run.mjs').EvalRun} the real eval: `runEval` of scripts/eval.mjs
 */
function realEval() {
    return async (spec) => {
        const { runEval } = await import('./eval.mjs');
        const { report } = await runEval({
            seeds: spec.seeds,
            ticks: spec.ticks,
            policy: spec.policy,
            seedOffset: spec.seedOffset,
            configOverrides: spec.config,
            out: spec.out,
            workers: spec.workers,
            print: (line) => console.log(line),
        });
        return report;
    };
}

/** @returns {Required<Given>} the real eval, git side, output and files */
function realGiven() {
    return {
        evalRun: realEval(),
        proposeDeps: realProposeDeps(),
        print: (line) => console.log(line),
        write: writeFileMaking,
        readFile: (path) => readFileSync(path, 'utf8'),
    };
}

/**
 * @param {string} path where
 * @param {string} body the text
 * @returns {void}
 */
function writeFileMaking(path, body) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, body);
}
/* v8 ignore stop */

/** @typedef {Partial<{evalRun: import('./lib/sweep-run.mjs').EvalRun, proposeDeps: import('./lib/sweep-git.mjs').ProposeDeps,
 *   print: (line: string) => void, write: (path: string, body: string) => void, readFile: (path: string) => string}>} Given */

/**
 * Runs the sweep and writes its file.
 * @param {ReturnType<typeof parseArgs>} args the options
 * @param {{given: Required<Given>, today: string, print: (line: string) => void}} io the injected pieces
 * @returns {Promise<Record<string, any> | null>} the sweep file, or null when the sweep was refused
 */
async function sweep(args, { given, today, print }) {
    const problems = sweepProblems(args);
    problems.forEach((line) => print(line));
    if (problems.length > 0) {
        return null;
    }
    const file = await runSweep({ ...args, date: today }, { evalRun: given.evalRun, log: print });
    const path = sweepPath(file.key, file.date);
    given.write(path, `${JSON.stringify(file, null, 2)}\n`);
    print(`wrote ${path}; winner: ${file.winner ?? 'none'}`);
    return file;
}

/**
 * @param {string[]} argv the arguments
 * @param {Given} [given] the eval, the git side, the output, the file writer and reader (default: real)
 * @returns {Promise<number>} the exit code: 0 done, 2 refused
 */
export async function main(argv, given = {}) {
    const args = parseArgs(argv);
    const io = { ...realGiven(), ...given };
    const { print, proposeDeps: deps } = io;
    const file =
        args.from === null
            ? await sweep(args, { given: io, today: deps.today, print })
            : JSON.parse(io.readFile(args.from));
    if (file === null) {
        return 2;
    }
    if (args.propose) {
        propose(file, deps);
    }
    return 0;
}

/* v8 ignore start -- thin entrypoint; `main` is tested */
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    try {
        process.exitCode = await main(process.argv.slice(2));
    } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
    }
}
/* v8 ignore stop */
