// The lesson table (`node scripts/lesson-table.mjs`): plays every drill with its oracle, the input-only reference and
// random brains, adds the learn probe's table and a champion's drill cell, and prints one row per lesson with the four
// bars (docs/designs/senses-and-motor.md, Phase 3). A detector, never fitness; writes no genome.
import { readFileSync } from 'node:fs';
import { DRILLS } from '../js/evo/drill-scenarios.js';
import { RANDOM_BRAINS, drillSubject, instinctBrains, randomBrains } from '../js/evo/drill.js';
import { oracleSubject, ORACLE_DRILLS } from '../js/evo/lesson-oracles.js';
import { referenceSubject } from '../js/evo/memory-probe-references.js';
import { emitReport, runAsMain } from './lib/audit-io.mjs';
import { exitCodeOf, intFlag, parseFlags } from './lib/cli-args.mjs';
import { formatLessonTable, parseLearnTable } from './lib/lesson-table.mjs';

const USAGE =
    'usage: lesson-table [--trials <n>] [--seed <n>] [--learn <probe-learn-output.txt>] [--champions-json <drill.json>] [--out <path>]';

/**
 * @param {import('./lib/lesson-table.mjs').LessonBars['random']} sum the running pooled score
 * @param {{wins: number, trials: number}} score one random brain's score
 * @returns {{wins: number, trials: number}} the pooled score
 */
const pool = (sum, score) => ({ wins: sum.wins + score.wins, trials: sum.trials + score.trials });

/**
 * @param {import('../js/evo/memory-probe-run.js').Subject[]} brains the brains
 * @param {import('../js/evo/drill-scenarios.js').Drill} drill the drill
 * @param {{seed: number, trials: number}} options the seed and trials
 * @returns {{wins: number, trials: number}} the brains' pooled score
 */
const pooled = (brains, drill, options) =>
    brains.map((brain) => drillSubject(drill, brain, options)).reduce(pool, { wins: 0, trials: 0 });

/**
 * @param {string | null} path a `npm run drill --json` file, or null
 * @returns {Record<string, number>} the best champion win share per drill (none for a drill no champion was drilled on)
 */
function championBars(path) {
    /** @type {Record<string, number>} */
    const best = {};
    if (path === null) {
        return best;
    }
    for (const row of JSON.parse(readFileSync(path, 'utf8')).rows) {
        for (const [drill, cell] of Object.entries(row.cells ?? {})) {
            if (cell !== null) {
                best[drill] = Math.max(best[drill] ?? 0, /** @type {any} */ (cell).winShare);
            }
        }
    }
    return best;
}

/**
 * @param {string[]} argv command-line arguments after the script name
 * @param {{print?: (text: string) => void}} [io] where the table prints
 * @returns {Promise<number>} the process exit code
 */
export async function main(argv, { print = console.log } = {}) {
    return exitCodeOf(async () => {
        const args = /** @type {any} */ (
            parseFlags(argv, {
                valueFlags: {
                    '--trials': intFlag('trials', 1, USAGE),
                    '--seed': intFlag('seed', 0, USAGE),
                    '--learn': (v) => ['learn', String(v)],
                    '--champions-json': (v) => ['champions', String(v)],
                    '--out': (v) => ['out', String(v)],
                },
                defaults: { trials: 64, seed: 1, learn: null, champions: null, out: null },
                usage: USAGE,
            })
        );
        const learn = args.learn === null ? {} : parseLearnTable(readFileSync(args.learn, 'utf8'));
        const champions = championBars(args.champions);
        const options = { seed: args.seed, trials: args.trials };
        const rows = DRILLS.map((drill) => ({
            lesson: drill.name,
            oracle: ORACLE_DRILLS.includes(drill.name) ? drillSubject(drill, oracleSubject(drill.name), options) : null,
            reader: drillSubject(drill, referenceSubject('input-reader'), options),
            random: pooled(randomBrains(drill, options), drill, options),
            instinct: pooled(instinctBrains(drill, options), drill, options),
            learn: learn[drill.name] ?? null,
            champion: champions[drill.name] ?? null,
        }));
        const text = `${formatLessonTable(rows)}\n(${args.trials} trials per cell, seed ${args.seed}; random and instinct = ${RANDOM_BRAINS} brains pooled each; [x] is the Wilson low bound)`;
        emitReport(text, { print, out: args.out });
    });
}

await runAsMain(import.meta.url, main);
