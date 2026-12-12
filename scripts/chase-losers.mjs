// The chase-losers reading (fair-chase.md T7i): `npm run diag:chase-losers -- --seeds 1,2,3,4 --ticks 200000 [--json <file>]`.
// Runs each seed headless and compares the chases of hunters that starve with those of hunters that reach `juvenileTicks` alive, by the
// hunter's age at the opening, then prints the verdicts on A3-catch and A3-exposure at the bars written in the doc, per seed and pooled. The same pass reads the
// energy ledger (fair-chase.md T7j): A4-income, A4-burn and A4-start, for lives born at or after burn-in, and the bite kicks (T7k):
// A5-small, A5-target and A5-parent, with the reconstruction check of the bites' factors; and the bite-cost split (T7l): A6-miss, A6-hold and
// A6-explains, with the check that the split adds up to the ledger's bite cost; and the empty-jaw reading (T7m): A7-inherits, A7-recoils,
// A7-pays and A7-reach, whose prediction and bars are in `lib/chase-losers-empty-jaw.mjs`; and the matched budget contrast (T7n, T7o), which
// reconciles every hunter's energy and splits the gap between starved hunters and survivors (B1-start, `lib/chase-losers-contrast.mjs`).
// `--pool <a.json,b.json>` runs no world: it reads the last two over seeds run apart.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { exitCodeOf, parseFlags } from './lib/cli-args.mjs';
import {
    addReading,
    createReading,
    formatExposure,
    formatGroup,
    verdictCatch,
    verdictExposure,
} from './lib/chase-losers.mjs';
import { addLedgerReading, createLedgerReading, LEDGER_EDGES } from './lib/energy-ledger.mjs';
import { formatLedgerGroup, ledgerVerdicts } from './lib/energy-ledger-verdict.mjs';
import { addKickReading, createKickReading, kickVerdicts } from './lib/bite-kicks.mjs';
import { formatCheck, formatKickReading } from './lib/bite-kicks-format.mjs';
import { addBiteReading, createBiteReading } from './lib/bite-cost.mjs';
import { biteCostVerdicts, biteGroupJson, formatBiteGroup, formatSplitCheck } from './lib/bite-cost-verdict.mjs';
import { readRows, seedLines, seedsReport } from './lib/chase-losers-seeds.mjs';
import { collectLosers } from './lib/chase-losers-world.mjs';
import { parseJsonArgs, readConfig } from './starved-hunters.mjs';

const USAGE =
    'usage: chase-losers --seeds <n,n,...> --ticks <n> [--config <file.json>] [--policy <name>|live] [--burn-in <ticks>] [--json <file>]\n       chase-losers --pool <a.json,b.json,...>';

/**
 * @param {string[]} argv command-line arguments after the script name
 * @returns {ReturnType<typeof parseJsonArgs>} the options
 * @throws {Error} on a bad flag, or no seed or ticks
 */
export function parseArgs(argv) {
    return parseJsonArgs(argv, USAGE);
}

const dump = (/** @type {Record<string, Float64Array | number>} */ g) =>
    Object.fromEntries(Object.entries(g).map(([k, v]) => [k, typeof v === 'number' ? v : Array.from(v)]));

const kickGroupJson = (/** @type {import('./lib/bite-kicks.mjs').KickGroup} */ g) => ({
    bites: Array.from(g.bites),
    sums: Array.from(g.sums),
    births: g.births,
});

const kicksJson = (/** @type {import('./lib/bite-kicks.mjs').KickReading} */ r) => ({
    check: r.check,
    starved: kickGroupJson(r.starved),
    lived: kickGroupJson(r.lived),
});

const ledgerJson = (/** @type {import('./lib/energy-ledger.mjs').LedgerReading} */ r) => ({
    starved: dump(r.starved),
    lived: dump(r.lived),
});

/**
 * @param {import('./lib/energy-ledger.mjs').LedgerReading} ledger the pooled ledger reading
 * @param {number} burnIn the first birth tick read
 * @returns {{lines: string[], verdicts: string[]}} the pooled ledger table and verdict lines, and the verdicts
 */
function ledgerReport(ledger, burnIn) {
    const a4 = ledgerVerdicts(ledger);
    return {
        lines: [
            `energy ledger, lives born at or after tick ${burnIn} (age edges ${LEDGER_EDGES.join(', ')}; herd meals not in income, no per-slot herd ledger):`,
            ...formatLedgerGroup('starved', ledger.starved),
            ...formatLedgerGroup('lived', ledger.lived),
            ...a4.map((v) => v.line),
        ],
        verdicts: a4.map((v) => v.verdict),
    };
}

/**
 * @param {import('./lib/bite-kicks.mjs').KickReading} kicks the pooled bite-kick reading
 * @param {number} burnIn the first birth tick read
 * @returns {{lines: string[], verdicts: string[]}} the pooled bite-kick check, tables and verdict lines, and the verdicts
 */
function kickReport(kicks, burnIn) {
    const a5 = kickVerdicts(kicks.starved, kicks.lived);
    return {
        lines: [
            `bite kicks, lives born at or after tick ${burnIn} (factors read just before the feed phase):`,
            formatCheck(kicks.check),
            ...formatKickReading(kicks),
            ...a5.map((v) => v.line),
        ],
        verdicts: a5.map((v) => v.verdict),
    };
}

/**
 * @param {import('./lib/bite-cost.mjs').BiteReading} bite the pooled bite-cost split
 * @param {import('./lib/energy-ledger.mjs').LedgerReading} ledger the pooled ledger reading
 * @returns {{lines: string[], verdicts: string[]}} the pooled split check, tables and verdict lines, and the verdicts
 */
function biteCostReport(bite, ledger) {
    const a6 = biteCostVerdicts(bite, ledger);
    return {
        lines: [
            'bite cost split (landed kicks, recoils and strike misses; lives as in the energy ledger):',
            formatSplitCheck(bite, ledger),
            ...formatBiteGroup('starved', { bite: bite.starved, ledger: ledger.starved }),
            ...formatBiteGroup('lived', { bite: bite.lived, ledger: ledger.lived }),
            ...a6.map((v) => v.line),
        ],
        verdicts: a6.map((v) => v.verdict),
    };
}

/** @typedef {import('./lib/chase-losers-seeds.mjs').SeedRow} SeedRow */

/**
 * @param {import('./lib/chase-losers.mjs').Reading} pool the pooled chase reading
 * @param {{seeds: number[], burnIn: number}} args the run's seeds and burn-in
 * @returns {string[]} the pooled chase tables, exposures and lives counted
 */
function pooledLines(pool, args) {
    return [
        ...formatGroup('starved', pool.starved),
        ...formatGroup('lived', pool.lived),
        formatExposure('starved last 500 ticks', pool.starvedExposure),
        formatExposure('world', pool.worldExposure),
        `pooled over ${args.seeds.length} seeds from tick ${args.burnIn}: ${pool.lives.starved} starved lives, ${pool.lives.lived} lived`,
    ];
}

/**
 * @param {number} seed the seed
 * @param {ReturnType<typeof collectLosers>} one the seed's reading
 * @param {(line: string) => void} print where the output goes
 * @returns {string} the seed's A3-catch verdict
 */
function printSeed(seed, one, print) {
    const catches = verdictCatch(one.starved, one.lived);
    print(`seed ${seed}: ${one.lives.starved} starved lives, ${one.lives.lived} lived`);
    print(`  ${catches.line}`);
    print(`  ${verdictExposure(one.starvedExposure, one.worldExposure).line}`);
    for (const v of ledgerVerdicts(one.ledger)) {
        print(`  ${v.line}`);
    }
    print(`  ${formatCheck(one.kicks.check)}`);
    for (const v of kickVerdicts(one.kicks.starved, one.kicks.lived)) {
        print(`  ${v.line}`);
    }
    print(`  ${formatSplitCheck(one.biteCost, one.ledger)}`);
    for (const line of [
        ...biteCostVerdicts(one.biteCost, one.ledger).map((v) => v.line),
        ...seedLines({ seed, ...one }),
    ]) {
        print(`  ${line}`);
    }
    return catches.verdict;
}

/**
 * @param {string} file where to write
 * @param {import('./lib/chase-losers.mjs').Reading} pool the pooled chase reading
 * @param {{ledger: import('./lib/energy-ledger.mjs').LedgerReading, kicks: import('./lib/bite-kicks.mjs').KickReading, biteCost: import('./lib/bite-cost.mjs').BiteReading, rows: SeedRow[]}} pooled the pooled ledger, bite-kick and bite-cost readings, and the seeds' rows
 * @returns {void}
 */
function writeJson(file, pool, { ledger, kicks, biteCost, rows }) {
    const out = {
        lives: pool.lives,
        starved: dump(pool.starved),
        lived: dump(pool.lived),
        starvedExposure: pool.starvedExposure,
        worldExposure: pool.worldExposure,
        ledger: ledgerJson(ledger),
        kicks: kicksJson(kicks),
        biteCost: { starved: biteGroupJson(biteCost.starved), lived: biteGroupJson(biteCost.lived) },
        seeds: rows,
    };
    writeFileSync(file, `${JSON.stringify(out)}\n`);
}

/**
 * Runs every seed, printing each one's verdicts, and pools the readings.
 * @param {ReturnType<typeof parseArgs>} args the options
 * @param {(line: string) => void} print where the output goes
 * @returns {{pool: import('./lib/chase-losers.mjs').Reading, ledger: import('./lib/energy-ledger.mjs').LedgerReading, kicks: import('./lib/bite-kicks.mjs').KickReading, biteCost: import('./lib/bite-cost.mjs').BiteReading, rows: SeedRow[], holding: number}}
 *   the pooled readings, the seeds' rows and how many seeds held A3-catch
 */
function runSeeds(args, print) {
    const configOverrides = readConfig(args.config);
    const sums = {
        pool: createReading(),
        ledger: createLedgerReading(),
        kicks: createKickReading(),
        biteCost: createBiteReading(),
        rows: /** @type {SeedRow[]} */ ([]),
        holding: 0,
    };
    for (const seed of args.seeds) {
        const one = collectLosers({
            seed,
            ticks: args.ticks,
            configOverrides,
            policy: args.policy,
            burnIn: args.burnIn,
        });
        sums.holding += Number(printSeed(seed, one, print) === 'holds');
        addReading(sums.pool, one);
        addLedgerReading(sums.ledger, one.ledger);
        addKickReading(sums.kicks, one.kicks);
        addBiteReading(sums.biteCost, one.biteCost);
        sums.rows.push({ seed, jaw: one.jaw, contrast: one.contrast });
    }
    return sums;
}

/**
 * Runs the reading and prints it.
 * @param {string[]} argv command-line arguments after the script name
 * @param {(line: string) => void} print where the output goes
 * @returns {{starved: import('./lib/chase-losers.mjs').Group, lived: import('./lib/chase-losers.mjs').Group, verdicts: string[], ledgerVerdicts: string[], kickVerdicts: string[], biteCostVerdicts: string[], jawVerdicts: string[], contrastVerdict: string, kicks: import('./lib/bite-kicks.mjs').KickReading}}
 *   the pooled groups and the pooled verdicts (`holds`, `refused` or `no data`): `verdicts` (A3-catch, A3-exposure), `ledgerVerdicts` (A4-income, A4-burn, A4-start), `kickVerdicts` (A5-small, A5-target, A5-parent), `biteCostVerdicts` (A6-miss, A6-hold, A6-explains) and `jawVerdicts` (A7-inherits, A7-recoils, A7-pays, A7-reach), `contrastVerdict` (B1-start: `holds`, `refused` or `no verdict`), with the pooled `kicks`
 */
export function runChaseLosers(argv, print) {
    const args = parseArgs(argv);
    const { pool, ledger, kicks, biteCost, rows, holding } = runSeeds(args, print);
    const catches = verdictCatch(pool.starved, pool.lived, { holding, seeds: args.seeds.length });
    const exposure = verdictExposure(pool.starvedExposure, pool.worldExposure);
    const a4 = ledgerReport(ledger, args.burnIn);
    const a5 = kickReport(kicks, args.burnIn);
    const a6 = biteCostReport(biteCost, ledger);
    const apart = seedsReport(rows);
    const tail = [a4, a5, a6, apart].flatMap((report) => report.lines);
    for (const line of [...pooledLines(pool, args), catches.line, exposure.line, ...tail]) {
        print(line);
    }
    if (args.json !== null) {
        writeJson(args.json, pool, { ledger, kicks, biteCost, rows });
    }
    return {
        starved: pool.starved,
        lived: pool.lived,
        verdicts: [catches.verdict, exposure.verdict],
        ledgerVerdicts: a4.verdicts,
        kickVerdicts: a5.verdicts,
        biteCostVerdicts: a6.verdicts,
        jawVerdicts: apart.jawVerdicts,
        contrastVerdict: apart.contrastVerdict,
        kicks,
    };
}

/**
 * Reads seeds run apart, from their `--json` files, and prints each one's contrast and the verdicts over them all.
 * @param {string[]} argv command-line arguments after the script name
 * @param {(line: string) => void} print where the output goes
 * @returns {ReturnType<typeof seedsReport>} the report
 */
export function poolChaseLosers(argv, print) {
    const { files } = /** @type {any} */ (
        parseFlags(argv, {
            valueFlags: { '--pool': (v) => ['files', String(v).split(',')] },
            defaults: { files: [] },
            usage: USAGE,
        })
    );
    const rows = readRows(files);
    for (const row of rows) {
        print(`seed ${row.seed}`);
        seedLines(row).forEach((line) => print(`  ${line}`));
    }
    const report = seedsReport(rows);
    report.lines.forEach((line) => print(line));
    return report;
}

/** @type {(argv: string[]) => Promise<number>} runs the script on `argv` and returns the process exit code: 1 on a bad flag or a budget that does not reconcile */
export const main = (argv) =>
    exitCodeOf(async () => (argv.includes('--pool') ? poolChaseLosers : runChaseLosers)(argv, console.log));

/* v8 ignore start -- thin CLI entry; main is tested */
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    process.exitCode = await main(process.argv.slice(2));
}
/* v8 ignore stop */
