// The matched starved-against-survivor contrast of one seed (fair-chase.md, "Hunter survival before tuning", T7o): each starved hunter is
// paired with a hunter that lived, cut at the age the starved one died, and the gap in closing energy is split into the gap they
// started with, the intake one had and the other lacked, and the extra spending by category. Two passes over the same starved lives:
// `matched` pairs within a birth-energy decile, `anyStart` repeats it without the decile. Pairs never cross a birth source.
//
// Survivors are few, so one may stand for several starved hunters. The order is fixed, so a pairing is a function of the lives alone: starved
// hunters choose in order of birth tick then genome id, and each takes the survivor the pass has used least, ties to the earliest in the
// same order. Reuse adds no replication: the seed is the unit of the verdict, and a seed that leans on too few survivors is not readable
// (`READABLE.survivors`). So every starved hunter with a survivor in its source and decile is paired. A decile is the tenth of the source's
// primary lives (starved and alive together) strictly below a birth energy, so equal energies always share one.

import { FATES, INTAKE, residualOf, SPEND, spanOf } from '../../js/evo/hunter-budget.js';
import { mean } from '../../js/evo/metrics-stats.js';

/** A seed is read only with this many pairs, this share of its starved hunters matched and this many distinct survivors in the matched pass. */
export const READABLE = Object.freeze({ pairs: 10, retained: 0.5, survivors: 5 });
const DECILES = 10;

/** @typedef {import('./chase-losers-budget-world.mjs').BudgetLife} BudgetLife */
/** @typedef {{gap: number, opening: number, intake: number, residual: number, spend: Record<string, number>}} GapSplit the closing gap (survivor less starved) and its
 *   parts, which add up to it: `opening` and `intake` are what the survivor had more of, each `spend` what the starved hunter spent more */
/** @typedef {{starved: number, alive: number, age: number} & GapSplit} Pair the two genome ids, the age both are read at and the split */

const inOrder = (/** @type {BudgetLife} */ a, /** @type {BudgetLife} */ b) => a.born - b.born || a.id - b.id;
const sum = (/** @type {ArrayLike<number>} */ values) => Array.from(values).reduce((x, y) => x + y, 0);

/**
 * @param {BudgetLife[]} lives one source's primary lives
 * @returns {Map<BudgetLife, number>} each life's birth-energy decile, 0 to 9
 */
export function decilesOf(lives) {
    return new Map(
        lives.map((life) => {
            const below = lives.filter((other) => other.initial < life.initial).length;
            return [life, Math.floor((DECILES * below) / lives.length)];
        }),
    );
}

/**
 * Pairs each starved life with the survivor used least so far, which may be one used before.
 * @param {BudgetLife[]} starved the starved lives
 * @param {BudgetLife[]} alive the survivors
 * @param {(starved: BudgetLife, alive: BudgetLife) => boolean} fits whether two lives may pair
 * @returns {[BudgetLife, BudgetLife][]} the pairs, in the starved lives' order; a life no survivor fits is left out
 */
export function pairUp(starved, alive, fits) {
    const pool = [...alive].sort(inOrder).map((life) => ({ life, uses: 0 }));
    /** @type {[BudgetLife, BudgetLife][]} */
    const pairs = [];
    for (const life of [...starved].sort(inOrder)) {
        const fitting = pool.filter((survivor) => fits(life, survivor.life));
        if (fitting.length > 0) {
            const least = fitting.reduce((best, survivor) => (survivor.uses < best.uses ? survivor : best));
            least.uses += 1;
            pairs.push([life, least.life]);
        }
    }
    return pairs;
}

/** @typedef {{distinct: number, most: number}} SurvivorUse how many survivors a pass used, and the most times it used one */

/**
 * @param {Pair[]} pairs the pairs of a pass
 * @returns {SurvivorUse} how far they lean on the same survivors (zeros with no pair)
 */
export function useOf(pairs) {
    /** @type {Map<number, number>} */
    const uses = new Map();
    for (const { alive } of pairs) {
        uses.set(alive, (uses.get(alive) ?? 0) + 1);
    }
    return { distinct: uses.size, most: Math.max(0, ...uses.values()) };
}

/**
 * Splits the closing gap of a pair at the age the starved hunter died.
 * @param {BudgetLife} starved the starved life
 * @param {BudgetLife} alive the survivor, which lived past that age
 * @returns {Pair} the pair
 */
export function splitGap(starved, alive) {
    const { age } = starved.budget;
    const dead = spanOf(starved.budget, 0, age);
    const lived = spanOf(alive.budget, 0, age);
    const intakeOf = (/** @type {typeof dead} */ span) => sum(span.flows.subarray(0, INTAKE.length));
    return {
        starved: starved.id,
        alive: alive.id,
        age,
        gap: lived.closing - dead.closing,
        opening: lived.opening - dead.opening,
        intake: intakeOf(lived) - intakeOf(dead),
        residual: residualOf(lived) - residualOf(dead),
        spend: Object.fromEntries(
            SPEND.map((name, i) => [name, dead.flows[INTAKE.length + i] - lived.flows[INTAKE.length + i]]),
        ),
    };
}

/**
 * @param {GapSplit[]} pairs the pairs of a pass
 * @returns {GapSplit | null} the mean gap and its mean parts, negative ones included; null with no pair
 */
export function meanSplit(pairs) {
    if (pairs.length === 0) {
        return null;
    }
    const over = (/** @type {(pair: GapSplit) => number} */ pick) => mean(pairs.map(pick));
    return {
        gap: over((p) => p.gap),
        opening: over((p) => p.opening),
        intake: over((p) => p.intake),
        residual: over((p) => p.residual),
        spend: Object.fromEntries(SPEND.map((name) => [name, over((p) => p.spend[name])])),
    };
}

/**
 * @param {GapSplit | null} split a mean split
 * @returns {Record<string, number> | null} each part over the gap (they add up to 1, a negative part included), or null when the gap is 0 or
 *   negative: a share of it would mean nothing
 */
export function sharesOf(split) {
    if (split === null || !(split.gap > 0)) {
        return null;
    }
    const { gap, opening, intake, spend } = split;
    return Object.fromEntries(Object.entries({ opening, intake, ...spend }).map(([name, part]) => [name, part / gap]));
}

/** @typedef {{lives: number, bands: {ticks: number, flows: number[]}[]}} Exposure a group's ticks and flows (in `FLOWS` order) by age band */

/**
 * @param {BudgetLife[]} lives the lives of one group
 * @returns {Exposure} their bands summed
 */
export function exposureOf(lives) {
    /** @type {Exposure} */
    const out = { lives: lives.length, bands: [] };
    for (const band of lives.flatMap((life) => life.bands.map((b, i) => ({ ...b, i })))) {
        const into = (out.bands[band.i] ??= { ticks: 0, flows: new Array(band.flows.length).fill(0) });
        into.ticks += band.ticks;
        band.flows.forEach((value, f) => (into.flows[f] += value));
    }
    return out;
}

/**
 * The gap in birth energy before any matching: each starved hunter against the mean survivor of its own source.
 * @param {BudgetLife[]} starved the starved lives
 * @param {BudgetLife[]} alive the survivors
 * @returns {{lives: number, gap: number | null}} the starved lives whose source has a survivor, and their mean gap (null with none)
 */
function startGap(starved, alive) {
    const gaps = starved.flatMap((life) => {
        const peers = alive.filter((survivor) => survivor.source === life.source);
        return peers.length === 0 ? [] : [mean(peers.map((p) => p.initial)) - life.initial];
    });
    return { lives: gaps.length, gap: gaps.length === 0 ? null : mean(gaps) };
}

/**
 * @typedef {object} SeedContrast one seed's contrast, as the JSON holds it
 * @property {Record<string, number>} fates the lives by fate (`FATES`); only `starved` and `alive` enter the contrast
 * @property {number} retained the share of the starved hunters the matched pass paired (0 with none)
 * @property {{matched: SurvivorUse, anyStart: SurvivorUse}} survivors the distinct survivors of each pass and the most times one was used
 * @property {boolean} readable whether the matched pass meets every bar of `READABLE`
 * @property {{lives: number, gap: number | null}} startGap the birth-energy gap before matching
 * @property {{lives: number, initial: number | null}} unpaired the starved hunters with no survivor in their source and decile, and their mean birth energy
 * @property {GapSplit | null} matched the mean split of the decile-matched pairs
 * @property {GapSplit | null} anyStart the mean split of the same starved hunters paired without the decile
 * @property {{matched: Pair[], anyStart: Pair[]}} pairs the pairs of each pass
 * @property {Record<string, {starved: Exposure, alive: Exposure}>} exposure the two groups' bands by birth source
 * @property {Record<string, any>[]} lives every life read: `born`, `id`, `source`, `mother`, `initial`, `fate`, `cause` and `age`
 */

/**
 * @param {BudgetLife[]} lives a seed's lives
 * @returns {SeedContrast} its contrast
 */
export function contrastOf(lives) {
    const of = (/** @type {string} */ fate) => lives.filter((life) => life.fate === fate);
    const [starved, alive] = [of('starved'), of('alive')];
    const sources = [...new Set([...starved, ...alive].map((life) => life.source))].sort();
    const bySource = sources.map((source) => [...starved, ...alive].filter((life) => life.source === source));
    const decile = new Map(bySource.flatMap((group) => [...decilesOf(group)]));
    const sameSource = (/** @type {BudgetLife} */ a, /** @type {BudgetLife} */ b) => a.source === b.source;
    const close = pairUp(starved, alive, (a, b) => sameSource(a, b) && decile.get(a) === decile.get(b));
    const kept = close.map(([life]) => life);
    const matched = close.map(([a, b]) => splitGap(a, b));
    const anyStart = pairUp(kept, alive, sameSource).map(([a, b]) => splitGap(a, b));
    const left = starved.filter((life) => !kept.includes(life));
    const survivors = { matched: useOf(matched), anyStart: useOf(anyStart) };
    const share = (/** @type {number} */ n) => (starved.length === 0 ? 0 : n / starved.length);
    return {
        fates: Object.fromEntries(FATES.map((fate) => [fate, of(fate).length])),
        retained: share(matched.length),
        survivors,
        readable:
            matched.length >= READABLE.pairs &&
            share(matched.length) >= READABLE.retained &&
            survivors.matched.distinct >= READABLE.survivors,
        startGap: startGap(starved, alive),
        unpaired: { lives: left.length, initial: left.length === 0 ? null : mean(left.map((l) => l.initial)) },
        matched: meanSplit(matched),
        anyStart: meanSplit(anyStart),
        pairs: { matched, anyStart },
        exposure: Object.fromEntries(
            sources.map((source) => {
                const from = (/** @type {BudgetLife[]} */ group) =>
                    exposureOf(group.filter((l) => l.source === source));
                return [source, { starved: from(starved), alive: from(alive) }];
            }),
        ),
        lives: lives.map(({ born, id, source, mother, initial, fate, cause, budget }) => ({
            born,
            id,
            source,
            mother,
            initial,
            fate,
            cause,
            age: budget.age,
        })),
    };
}
