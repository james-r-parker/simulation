// The weekly retro's measurements (docs/designs/improvement-loop.md, Phase 3). Pure: `scripts/retro.mjs` gathers the
// ledger, the `gates` artifacts and the merged pull requests and writes the result to `evals/retros/R<n>.json`.

/** A retro is due when the ledger holds this many entries newer than the newest retro. */
export const RETRO_EVERY = 5;

/** What a pull request body shows when it carries a measurement: `eval:compare` or `bench` output. */
const EVIDENCE = /eval:compare|\bbench\b|\bbench\./i;

/**
 * @typedef {{gate: string, status: 'passed' | 'failed' | 'skipped', seconds: number}} GateRow
 * @typedef {{id: string, predicted?: Record<string, string>, verdicts?: Record<string, string>, predictionAt?: string,
 *   resultAt?: string}} LedgerEntry
 * @typedef {{number: number, body: string, built: {heading: string, targets: string | null}[]}} PrRecord
 */

/**
 * @param {number} hits the numerator
 * @param {number} of the denominator
 * @returns {{considered: number, adherent: number, rate: number | null}} a share; the rate is null over nothing
 */
function share(hits, of) {
    return { considered: of, adherent: hits, rate: of === 0 ? null : hits / of };
}

/**
 * The share of entries with `predicted` whose every predicted verdict matched the recorded one (an entry whose
 * `verdicts` lack a predicted metric missed it). Entries without `predicted` are not counted.
 * @param {readonly LedgerEntry[]} ledger the ledger
 * @returns {{entries: number, hits: number, rate: number | null, missed: string[]}} the hit rate and the ids that missed
 */
export function predictionHitRate(ledger) {
    const counted = ledger.filter((e) => e.predicted !== undefined && Object.keys(e.predicted).length > 0);
    const hit = counted.filter((e) =>
        Object.entries(/** @type {object} */ (e.predicted)).every(([m, v]) => e.verdicts?.[m] === v),
    );
    const { considered, rate } = share(hit.length, counted.length);
    return {
        entries: considered,
        hits: hit.length,
        rate,
        missed: counted.filter((e) => !hit.includes(e)).map((e) => e.id),
    };
}

/**
 * @param {readonly {runId: string, gates: GateRow[] | null}[]} runs the `check` runs read, `gates` null when the
 *   artifact is missing or expired
 * @returns {{runs: number, missing: number, missingRuns: string[], gates: Record<string, {failed: number, passed: number,
 *   skipped: number, rate: number | null}>}} per gate, failed over non-skipped (the rate is null when it never ran), and
 *   the runs without an artifact, which count toward no gate
 */
export function gateFailureRates(runs) {
    /** @type {Record<string, {failed: number, passed: number, skipped: number, rate: number | null}>} */
    const gates = {};
    for (const run of runs) {
        for (const row of run.gates ?? []) {
            gates[row.gate] ??= { failed: 0, passed: 0, skipped: 0, rate: null };
            gates[row.gate][row.status] += 1;
        }
    }
    for (const g of Object.values(gates)) {
        g.rate = g.failed + g.passed === 0 ? null : g.failed / (g.failed + g.passed);
    }
    const missingRuns = runs.filter((r) => r.gates === null).map((r) => r.runId);
    return { runs: runs.length, missing: missingRuns.length, missingRuns, gates: sortedKeys(gates) };
}

/**
 * @param {Record<string, any>} object an object
 * @returns {Record<string, any>} the same entries with their keys sorted
 */
function sortedKeys(object) {
    return Object.fromEntries(
        Object.keys(object)
            .sort()
            .map((key) => [key, object[key]]),
    );
}

/**
 * The share of entries with a recorded result whose `predictionAt` is before `resultAt`. An entry with `predicted` and
 * a `resultAt` but no `predictionAt` is not adherent; an entry with no result yet is not counted.
 * @param {readonly LedgerEntry[]} ledger the ledger
 * @returns {{considered: number, adherent: number, rate: number | null, late: string[]}} the share and the ids that
 *   recorded the prediction at or after the result (or never)
 */
export function predictionBeforeResult(ledger) {
    const counted = ledger.filter((e) => e.predicted !== undefined && e.resultAt !== undefined);
    const ok = counted.filter(
        (e) =>
            e.predictionAt !== undefined && Date.parse(e.predictionAt) < Date.parse(/** @type {string} */ (e.resultAt)),
    );
    return { ...share(ok.length, counted.length), late: counted.filter((e) => !ok.includes(e)).map((e) => e.id) };
}

/**
 * The share of merged pull requests that mark a phase `(built)` whose Targets are not `none` and whose body holds
 * `eval:compare` or `bench` output.
 * @param {readonly PrRecord[]} prs merged pull requests with the phases they mark built
 * @returns {{considered: number, adherent: number, rate: number | null, without: number[]}} the share and the numbers
 *   of the pull requests with no measurement
 */
export function measurementAdherence(prs) {
    const counted = prs.filter((pr) => pr.built.some((p) => p.targets !== null && !/^none\b/i.test(p.targets)));
    const ok = counted.filter((pr) => EVIDENCE.test(pr.body));
    return {
        ...share(ok.length, counted.length),
        without: counted.filter((p) => !ok.includes(p)).map((p) => p.number),
    };
}

/**
 * @param {string} diff a pull request's unified diff
 * @returns {{heading: string, targets: string | null}[]} each phase heading the diff marks `(built)` (an added heading
 *   with no removed twin that was already built), with the `**Targets:**` line under it when the hunk shows one
 */
export function builtPhases(diff) {
    const lines = diff.split('\n');
    const heading = /^### (Phase \d+[^\n]*\(built\))/;
    const before = new Set(lines.filter((l) => l.startsWith('-###')).map((l) => heading.exec(l.slice(1))?.[1]));
    /** @type {{heading: string, targets: string | null}[]} */
    const out = [];
    lines.forEach((line, i) => {
        const found = line.startsWith('+') ? heading.exec(line.slice(1))?.[1] : undefined;
        if (found !== undefined && !before.has(found)) {
            const near = lines.slice(i + 1, i + 6).find((l) => /^[ +]\*\*Targets:\*\*/.test(l));
            out.push({
                heading: found,
                targets: near === undefined ? null : near.replace(/^[ +]\*\*Targets:\*\*\s*/, ''),
            });
        }
    });
    return out;
}

/**
 * @param {readonly string[]} names the file names in `evals/retros/`
 * @returns {number} the next retro number: one more than the highest `R<n>.json`, 1 for none
 */
export function nextRetroNumber(names) {
    const numbers = names.map((name) => /^R(\d+)\.json$/.exec(name)?.[1]).filter((n) => n !== undefined);
    return numbers.length === 0 ? 1 : Math.max(...numbers.map(Number)) + 1;
}

/**
 * @param {string} id a ledger id, `E<n>`
 * @returns {number} the number
 */
const idNumber = (id) => Number(id.slice(1));

/**
 * @param {readonly LedgerEntry[]} ledger the ledger
 * @param {readonly {ledgerHigh: number}[]} retros the retros written so far
 * @returns {{newer: number, due: boolean, since: number}} the ledger entries newer than the newest retro's
 *   `ledgerHigh` (all of them before the first retro) and whether `RETRO_EVERY` of them are in
 */
export function retroDue(ledger, retros) {
    const since = retros.reduce((high, r) => Math.max(high, r.ledgerHigh), 0);
    const newer = ledger.filter((e) => idNumber(e.id) > since).length;
    return { newer, due: newer >= RETRO_EVERY, since };
}

/**
 * @param {object} input what the CLI gathered
 * @param {readonly LedgerEntry[]} input.ledger the ledger
 * @param {readonly {runId: string, gates: GateRow[] | null}[]} input.runs the `check` runs and their artifacts
 * @param {readonly PrRecord[]} input.prs the merged pull requests
 * @param {number} input.n the retro number
 * @param {string} input.date `YYYY-MM-DD`
 * @returns {Record<string, any>} the retro file's contents
 */
export function buildRetro({ ledger, runs, prs, n, date }) {
    return {
        version: 1,
        id: `R${n}`,
        date,
        ledgerHigh: ledger.reduce((high, e) => Math.max(high, idNumber(e.id)), 0),
        predictionHitRate: predictionHitRate(ledger),
        gateFailureRates: gateFailureRates(runs),
        skillAdherence: {
            predictionBeforeResult: predictionBeforeResult(ledger),
            measurements: measurementAdherence(prs),
        },
    };
}
