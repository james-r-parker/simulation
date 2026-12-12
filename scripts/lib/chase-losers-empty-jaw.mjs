// The empty-jaw reading's pure core (fair-chase.md T7m, theory A7 of E313): why is holding BITE at nothing not selected out? Per hunter
// life it reads the share of ticks holding BITE with empty jaws, the recoils and the landed bites, then asks whether a child's share and
// recoil rate follow its mother's, whether a life that holds BITE more lands more bites, and whether the live archive's hunter champions
// tell a prey in reach from one beyond it (the reflex case `strike-in-reach`). No world, no RNG: `chase-losers-empty-jaw-world.mjs` feeds it.
//
// Prediction, written before any run (2026-12-12). If holding BITE at nothing is inherited and does not pay, selection should be removing
// it, so what keeps it in the world is the supply of new holders, not the hunters that breed:
//   - A7-inherits: predicted to hold (E192 read 0.47 between a hunter child and its hunter parents on an older rule set);
//   - A7-recoils: predicted refused, since a recoil needs kin or a too-big body in the jaws, which is the place and not the brain;
//   - A7-pays: predicted refused, since E313's starved hunters held BITE at nothing more and E311's gained less from bites;
//   - A7-reach: predicted to hold: the champions hold BITE on prey beyond reach nearly as much as on prey in reach.
// Were A7-pays to hold instead, the empty strikes are the price of the landed ones and the habit is not a fault to breed out.

import { blindShare, countedLives, parentChild } from '../../js/evo/blind-bite-lineage.js';
import { mean, pearson, stddev } from '../../js/evo/metrics-stats.js';

/**
 * The bars, fixed with the prediction above. A correlation verdict holds at or over its bar; A7-reach holds when the champions' BITE share on
 * prey in reach is under `reachGap` above their share on prey beyond it. Pooled, each also has to hold on `seedShare` of the seeds with data.
 */
export const EMPTY_JAW_BARS = Object.freeze({
    inherits: 0.3,
    pays: 0.2,
    reachGap: 0.25,
    seedShare: 0.75,
    minPairs: 30,
});

/** A life seen for fewer ticks has no share worth reading, as mother or as child (the bar of `blind-biters.mjs`). */
export const MIN_LIFE_TICKS = 100;
const FIFTHS = 5;
/** Genome ids are unique in a run only; a pooled seed's are moved up by this. */
const ID_STRIDE = 1e9;

/**
 * @typedef {object} JawLife one hunter life; `id`, `parentA`, `parentB`, `born`, `last`, `ticks` and `blind` read as in `BiteLife`
 * @property {number} id the genome id
 * @property {number} parentA the mother's genome id, 0 for none
 * @property {number} parentB always 0, so that `parentChild` pairs a child with its mother alone
 * @property {number} born the birth tick
 * @property {number} last the last tick it was seen alive
 * @property {number} ticks ticks seen alive
 * @property {number} blind ticks holding BITE with nothing in the jaws
 * @property {number} recoils ticks charged a recoil
 * @property {number} landed bites landed
 */
/** @typedef {{id: number, reach: number, beyond: number}} Strike a champion's BITE share on prey in reach and on prey beyond it */
/** @typedef {{lives: JawLife[], endTick: number, juvenileTicks: number, burnIn: number, strikes: Strike[]}} JawSeed one seed's reading */
/** @typedef {{verdict: 'holds' | 'refused' | 'no data', line: string}} JawVerdict */

const per100 = (/** @type {number} */ amount, /** @type {number} */ ticks) => (ticks > 0 ? (100 * amount) / ticks : 0);
const recoilRate = (/** @type {JawLife} */ life) => per100(life.recoils, life.ticks);
const landedRate = (/** @type {JawLife} */ life) => per100(life.landed, life.ticks);
const emptyShare = (/** @type {JawLife} */ life) => blindShare(/** @type {any} */ (life));

/**
 * @param {JawLife[]} lives the lives read
 * @returns {{n: number, share: number, landed: number}[]} the lives in fifths by empty-jaw share, lowest first: how many, their mean share and their
 *   landed bites per 100 ticks (bites over ticks, so a long life weighs more)
 */
function fifthsOf(lives) {
    const sorted = [...lives].sort((a, b) => emptyShare(a) - emptyShare(b) || a.id - b.id);
    const total = (/** @type {JawLife[]} */ part, /** @type {'landed' | 'ticks'} */ key) =>
        part.reduce((sum, life) => sum + life[key], 0);
    return Array.from({ length: FIFTHS }, (_, q) => {
        const part = sorted.slice(
            Math.floor((q * sorted.length) / FIFTHS),
            Math.floor(((q + 1) * sorted.length) / FIFTHS),
        );
        return {
            n: part.length,
            share: part.length === 0 ? 0 : mean(part.map(emptyShare)),
            landed: per100(total(part, 'landed'), total(part, 'ticks')),
        };
    });
}

/**
 * @param {JawSeed} seed a seed's, or the pooled, lives and strikes
 * @returns {{lives: number, empty: Record<string, number>, recoil: Record<string, number>, pays: {correlation: number, slope: number, fifths: ReturnType<typeof fifthsOf>}, reach: {champions: number, reach: number, beyond: number}}}
 *   the counted lives (born from burn-in, outcome known, seen `MIN_LIFE_TICKS`), the child-against-mother tables of the empty-jaw share and
 *   of the recoils per 100 ticks (`parentChild`), the landed bites per 100 ticks against the empty-jaw share, and the champions' mean BITE shares
 */
export function jawReading(seed) {
    const lives = /** @type {any[]} */ (seed.lives);
    const counted = /** @type {any[]} */ (countedLives(lives, seed)).filter((life) => life.ticks >= MIN_LIFE_TICKS);
    const held = counted.map(emptyShare);
    const landed = counted.map(landedRate);
    const r = counted.length > 1 ? pearson(held, landed) : NaN;
    const pairs = (/** @type {(life: any) => number} */ pick) => parentChild(lives, counted, MIN_LIFE_TICKS, pick);
    const average = (/** @type {'reach' | 'beyond'} */ kind) =>
        seed.strikes.length === 0 ? NaN : mean(seed.strikes.map((s) => s[kind]));
    return {
        lives: counted.length,
        empty: pairs(emptyShare),
        recoil: pairs(recoilRate),
        pays: {
            correlation: r,
            slope: Number.isNaN(r) ? NaN : (r * stddev(landed)) / stddev(held),
            fifths: fifthsOf(counted),
        },
        reach: { champions: seed.strikes.length, reach: average('reach'), beyond: average('beyond') },
    };
}

/** @typedef {ReturnType<typeof jawReading>} JawReading */

const fixed = (/** @type {number} */ x, digits = 2) => (Number.isNaN(x) ? '-' : x.toFixed(digits));

/**
 * @param {string} name the verdict's name
 * @param {{ok: boolean, known: boolean, detail: string}} reading whether it clears the bar, whether there is data and the text
 * @returns {JawVerdict} the verdict
 */
function verdictOf(name, { ok, known, detail }) {
    if (!known) {
        return { verdict: 'no data', line: `${name}: no data (${detail})` };
    }
    const verdict = ok ? 'holds' : 'refused';
    return { verdict, line: `${name} ${verdict}: ${detail}` };
}

/**
 * @param {string} name the verdict's name
 * @param {Record<string, number>} row a `parentChild` row
 * @param {string} what what is compared
 * @returns {JawVerdict} whether the child follows its mother
 */
function inheritVerdict(name, row, what) {
    const { minPairs, inherits } = EMPTY_JAW_BARS;
    return verdictOf(name, {
        known: row.pairs >= minPairs && !Number.isNaN(row.correlation),
        ok: row.correlation >= inherits,
        detail: `${what}, child against mother: correlation ${fixed(row.correlation)}, slope ${fixed(row.slope)}, mother ${fixed(row.parentBlind)}, child ${fixed(row.childBlind)} over ${row.pairs} pairs (bar: correlation at least ${inherits} on ${minPairs} pairs)`,
    });
}

/**
 * @param {JawReading} reading a seed's, or the pooled, reading
 * @returns {JawVerdict[]} A7-inherits, A7-recoils, A7-pays and A7-reach, at the bars alone
 */
export function jawVerdicts({ lives, empty, recoil, pays, reach }) {
    const { minPairs, pays: payBar, reachGap } = EMPTY_JAW_BARS;
    const gap = reach.reach - reach.beyond;
    return [
        inheritVerdict('A7-inherits', empty, 'empty-jaw BITE share'),
        inheritVerdict('A7-recoils', recoil, 'recoils per 100 ticks'),
        verdictOf('A7-pays', {
            known: lives >= minPairs && !Number.isNaN(pays.correlation),
            ok: pays.correlation >= payBar,
            detail: `landed bites per 100 ticks against empty-jaw share: correlation ${fixed(pays.correlation)}, slope ${fixed(pays.slope)} over ${lives} lives (bar: correlation at least ${payBar} on ${minPairs} lives)`,
        }),
        verdictOf('A7-reach', {
            known: reach.champions > 0,
            ok: gap < reachGap,
            detail: `${reach.champions} hunter champions hold BITE on ${fixed(reach.reach)} of ticks with prey in reach and ${fixed(reach.beyond)} beyond it, gap ${fixed(gap)} (bar: under ${reachGap})`,
        }),
    ];
}

/**
 * @param {JawSeed[]} seeds the seeds' readings
 * @returns {JawSeed} one reading of them all, with genome ids kept apart by seed (a life alive at the end of its run stays censored)
 */
export function poolJawSeeds(seeds) {
    const endTick = Math.max(...seeds.map((s) => s.endTick));
    const up = (/** @type {number} */ id, /** @type {number} */ i) => (id > 0 ? id + (i + 1) * ID_STRIDE : 0);
    return {
        ...seeds[0],
        endTick,
        lives: seeds.flatMap((seed, i) =>
            seed.lives.map((life) => ({
                ...life,
                id: up(life.id, i),
                parentA: up(life.parentA, i),
                last: life.last === seed.endTick ? endTick : life.last,
            })),
        ),
        strikes: seeds.flatMap((s) => s.strikes),
    };
}

/**
 * @param {JawSeed[]} seeds the seeds' readings
 * @returns {JawVerdict[]} the pooled verdicts: each holds when the pooled reading clears its bar and so do three quarters (rounded up) of the seeds with data
 */
export function pooledJawVerdicts(seeds) {
    const alone = seeds.map((seed) => jawVerdicts(jawReading(seed)));
    return jawVerdicts(jawReading(poolJawSeeds(seeds))).map((pooled, v) => {
        const known = alone.map((verdicts) => verdicts[v].verdict).filter((verdict) => verdict !== 'no data');
        if (pooled.verdict === 'no data') {
            return pooled;
        }
        const holding = known.filter((verdict) => verdict === 'holds').length;
        const need = Math.max(1, Math.ceil(EMPTY_JAW_BARS.seedShare * known.length));
        const holds = pooled.verdict === 'holds' && holding >= need;
        const line = pooled.line.replace(/ (holds|refused): /, holds ? ' holds: ' : ' refused: ');
        return {
            verdict: holds ? 'holds' : 'refused',
            line: `${line}; holds on ${holding} of ${known.length} seeds with data (bar: ${need})`,
        };
    });
}

/**
 * @param {JawReading} reading a reading
 * @returns {string[]} the fifths table: lives by empty-jaw share, lowest first, and the landed bites per 100 ticks of each fifth
 */
export function formatFifths({ lives, pays }) {
    return [
        `empty-jaw share in fifths of ${lives} lives: lives, mean share, landed bites per 100 ticks`,
        ...pays.fifths.map(
            (f, q) => `  q${q + 1}  ${String(f.n).padStart(5)}  ${fixed(f.share, 3)}  ${fixed(f.landed)}`,
        ),
    ];
}
