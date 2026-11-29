// The lesson table (senses-and-motor.md, Phase 3): one row per drill with five bars (the oracle, the input-only
// reference, the instinct prior alone, the learn probe and a champion). Pure: no files, no clock.
import { wilsonInterval } from '../../js/evo/binomial.js';
import { padTable } from './drill-report.mjs';

/**
 * @typedef {object} Score
 * @property {number} wins trials won
 * @property {number} trials trials played
 */

/**
 * @typedef {object} LearnBar
 * @property {number} best the best final win share over the populations
 * @property {number} hit populations that reached the bar
 * @property {number} populations populations run
 * @property {number | null} medianGenerations median generation of the first reach, or null
 */

/**
 * @typedef {object} LessonBars
 * @property {string} lesson the drill's name
 * @property {Score | null} oracle the scripted full-knowledge subject; null when the drill has none
 * @property {Score} reader the input-only reference
 * @property {Score} random the pooled random brains
 * @property {Score} instinct the pooled instinct brains: the same rows plus the live instinct, no selection
 * @property {LearnBar | null} learn the learn probe's reading
 * @property {number | null} champion the best champion win share; null when none could be drilled
 */

/**
 * @param {string} text the `npm run probe:learn` table
 * @returns {Record<string, LearnBar>} the learn bar of each lesson in it
 */
export function parseLearnTable(text) {
    /** @type {Record<string, LearnBar>} */
    const bars = {};
    for (const line of text.split('\n').slice(1)) {
        const [lesson, best, , reached, median] = line.trim().split(/\s{2,}/);
        const match = /^(\d+) of (\d+)$/.exec(reached ?? '');
        if (lesson !== undefined && match !== null) {
            bars[lesson] = {
                best: Number(best),
                hit: Number(match[1]),
                populations: Number(match[2]),
                medianGenerations: median === '-' ? null : Number(median),
            };
        }
    }
    return bars;
}

/**
 * @param {Score | null} score a score
 * @returns {string} `share [low]`, or `-`
 */
function scoreText(score) {
    if (score === null) {
        return '-';
    }
    const { low } = wilsonInterval(score.wins, score.trials);
    return `${(score.wins / score.trials).toFixed(2)} [${low.toFixed(2)}]`;
}

/**
 * @param {LearnBar | null} learn the learn bar
 * @returns {string} `best, hit of populations, median generations`, or `-`
 */
function learnText(learn) {
    if (learn === null) {
        return '-';
    }
    const gens = learn.medianGenerations === null ? 'never' : `gen ${learn.medianGenerations}`;
    return `${learn.best.toFixed(2)}, ${learn.hit} of ${learn.populations} (${gens})`;
}

/**
 * @param {readonly LessonBars[]} rows the lessons
 * @returns {string} the table: oracle, reader, random brains and instinct brains (win share and its Wilson low bound), learn probe, champion
 */
export function formatLessonTable(rows) {
    const head = [
        'lesson',
        'oracle',
        'reader',
        'random',
        'instinct',
        'learn probe (best, populations at 0.9)',
        'champion',
    ];
    const body = rows.map((r) => [
        r.lesson,
        scoreText(r.oracle),
        scoreText(r.reader),
        scoreText(r.random),
        scoreText(r.instinct),
        learnText(r.learn),
        r.champion === null ? '-' : r.champion.toFixed(2),
    ]);
    return padTable([head, ...body]).join('\n');
}
