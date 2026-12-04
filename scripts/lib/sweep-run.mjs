// Runs a config sweep (docs/designs/improvement-loop.md, Phase 2): the default and one eval per value on seeds 1-16,
// then the candidates and the default again on seeds 17-32. The eval is injected, so a test runs no world.
import { isCandidate, isWinner, sweepFile, verdictOf } from './sweep.mjs';

/**
 * @typedef {import('./sweep.mjs').SweepPlan} SweepPlan
 * @typedef {import('./sweep.mjs').Value} Value
 * @typedef {object} EvalSpec one eval to run
 * @property {string} label the arm: `default`, or the key and value
 * @property {Record<string, any>} config the config overrides
 * @property {number} seedOffset the first seed index
 * @property {number} seeds how many seeds
 * @property {number} ticks ticks per seed
 * @property {string} policy the policy
 * @property {string} out where the report goes
 * @property {number | null} workers the worker count, or null for the pool default
 * @typedef {(spec: EvalSpec) => Promise<Record<string, any>>} EvalRun runs one eval and returns its report
 */

/**
 * @param {Value} value a swept value
 * @returns {string} a file-name part
 */
const slug = (value) => String(value).replace(/[^a-z0-9.-]/gi, '_');

/**
 * @param {SweepPlan & {workers?: number | null}} plan the sweep
 * @param {string} dir the directory of the sweep's reports
 * @returns {(label: string, config: Record<string, any>, seedOffset: number) => EvalSpec} the spec builder
 */
function specs({ seeds, ticks, policy, workers = null }, dir) {
    return (label, config, seedOffset) => ({
        label,
        config,
        seedOffset,
        seeds,
        ticks,
        policy,
        workers,
        out: `${dir}/${label}-s${seedOffset + 1}-${seedOffset + seeds}.json`,
    });
}

/**
 * @param {SweepPlan & {date: string}} plan the sweep and the day
 * @param {{evalRun: EvalRun, log?: (line: string) => void}} deps the eval runner and where progress goes
 * @returns {Promise<Record<string, any>>} the sweep file
 */
export async function runSweep(plan, { evalRun, log = () => {} }) {
    const { key, values, primary, date, seeds } = plan;
    const spec = specs(plan, `evals/results/sweep-${key}-${date}`);
    const run = async (/** @type {EvalSpec} */ s) => {
        log(`eval ${s.label} seeds ${s.seedOffset + 1}-${s.seedOffset + s.seeds}`);
        return evalRun(s);
    };
    const base = spec('default', {}, 0);
    const baseline = { explore: base.out, confirm: /** @type {string | null} */ (null) };
    const baseReport = await run(base);
    /** @type {import('./sweep.mjs').ValueResult[]} */
    const results = [];
    let confirmBase = null;
    for (const value of values) {
        const label = `${key}-${slug(value)}`;
        const [arm, config] = [spec(label, { [key]: value }, 0), { [key]: value }];
        const explore = verdictOf(baseReport, await run(arm), { key, primary });
        const candidate = isCandidate(explore);
        let confirm = null;
        if (candidate) {
            confirmBase ??= await run(spec('default', {}, seeds));
            baseline.confirm = spec('default', {}, seeds).out;
            const next = spec(label, config, seeds);
            confirm = verdictOf(confirmBase, await run(next), { key, primary });
        }
        results.push({
            value,
            reports: { explore: arm.out, confirm: candidate ? spec(label, config, seeds).out : null },
            explore,
            candidate,
            confirm,
            winner: isWinner(confirm),
        });
    }
    return sweepFile({ ...plan, baseline, results });
}
