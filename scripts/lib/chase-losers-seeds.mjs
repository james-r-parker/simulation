// What the chase-losers pass keeps of each seed, and the two reports that read seeds one by one: the empty-jaw reading (T7m) and the matched
// budget contrast (T7o). A run's JSON holds these rows, so seeds run apart are pooled from their files (`--pool`) to the same lines.

import { readFileSync } from 'node:fs';
import { formatContrast, formatRates, startVerdict } from './chase-losers-contrast.mjs';
import { formatFifths, jawReading, jawVerdicts, pooledJawVerdicts, poolJawSeeds } from './chase-losers-empty-jaw.mjs';

/** @typedef {{seed: number, jaw: import('./chase-losers-empty-jaw.mjs').JawSeed, contrast: import('./chase-losers-match.mjs').SeedContrast}} SeedRow one seed's row */

/**
 * @param {SeedRow} row a seed's row
 * @returns {string[]} its empty-jaw verdicts and its contrast
 */
export const seedLines = ({ jaw, contrast }) => [
    ...jawVerdicts(jawReading(jaw)).map((v) => v.line),
    ...formatContrast(contrast),
    ...formatRates(contrast),
];

/**
 * @param {SeedRow[]} rows the seeds
 * @returns {{lines: string[], jawVerdicts: string[], contrastVerdict: string}} the fifths table and the verdict lines over all the seeds, and the verdicts
 */
export function seedsReport(rows) {
    const seeds = rows.map((row) => row.jaw);
    const a7 = pooledJawVerdicts(seeds);
    const start = startVerdict(rows.map((row) => row.contrast));
    return {
        lines: [...formatFifths(jawReading(poolJawSeeds(seeds))), ...a7.map((v) => v.line), start.line],
        jawVerdicts: a7.map((v) => v.verdict),
        contrastVerdict: start.verdict,
    };
}

/**
 * @param {string[]} files JSON files of earlier runs
 * @returns {SeedRow[]} their seeds' rows, in file order
 * @throws {Error} on a file with no rows, a contrast from before survivors could be reused, a seed given twice, or runs of another length, burn-in or age limit than the first
 */
export function readRows(files) {
    const rows = files.flatMap((file) => {
        const { seeds } = JSON.parse(readFileSync(file, 'utf8'));
        if (!Array.isArray(seeds) || seeds.length === 0) {
            throw new Error(`--pool: ${file} holds no seeds; write it with this version's --json`);
        }
        return /** @type {SeedRow[]} */ (seeds);
    });
    const runOf = (/** @type {SeedRow} */ { jaw }) =>
        `${jaw.endTick} ticks, burn-in ${jaw.burnIn}, age limit ${jaw.juvenileTicks}`;
    rows.forEach((row, i) => {
        if (row.contrast.survivors === undefined) {
            throw new Error(`--pool: seed ${row.seed} was paired without survivor reuse; run it again`);
        }
        if (rows.findIndex((other) => other.seed === row.seed) !== i) {
            throw new Error(`--pool: seed ${row.seed} is given twice`);
        }
        if (runOf(row) !== runOf(rows[0])) {
            throw new Error(`--pool: seed ${row.seed} ran ${runOf(row)}, seed ${rows[0].seed} ran ${runOf(rows[0])}`);
        }
    });
    return rows;
}
