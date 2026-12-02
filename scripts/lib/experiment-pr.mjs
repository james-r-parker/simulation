// The ledger entry an experiment PR adds, read by `.github/workflows/experiment.yml` (docs/designs/improvement-loop.md,
// Phase 1). Pure: the CLI runs git and writes the job outputs. The entry's values reach a workflow's shell, so each is
// checked against a strict pattern here and a value that fails is refused, never passed on.

/** Where ledger entries live. */
export const LEDGER_DIR = 'evals/ledger';
const LEDGER = /^evals\/ledger\/E\d+\.json$/;
const POLICY = /^[a-z0-9][a-z0-9-]*$/;
const METRIC = /^[a-z0-9_.@]+$/;
const ID = /^E\d+$/;

/**
 * @typedef {{id: string, beforePolicy: string, afterPolicy: string, targets: string[]}} Arms
 */

/**
 * @param {readonly string[]} added the paths the PR adds
 * @returns {string} the one ledger entry among them
 * @throws {Error} when the PR adds none or more than one
 */
export function pickEntry(added) {
    const entries = added.filter((path) => LEDGER.test(path));
    if (entries.length !== 1) {
        const found = entries.length === 0 ? 'none' : entries.join(', ');
        throw new Error(`experiment: the PR must add exactly one evals/ledger/E<id>.json, found ${found}`);
    }
    return entries[0];
}

/**
 * @param {string} field the field's name
 * @param {unknown} value its value
 * @param {RegExp} pattern what it must match
 * @returns {string} the value
 * @throws {Error} naming the field when the value does not match
 */
function checked(field, value, pattern) {
    if (typeof value !== 'string' || !pattern.test(value)) {
        throw new Error(`experiment: ${field} ${JSON.stringify(value)} does not match ${pattern}`);
    }
    return value;
}

/**
 * @param {Record<string, any>} record a parsed ledger entry
 * @returns {Arms} what the two arms run and what the comparison reads; a missing policy is `live`
 * @throws {Error} naming the field of a value that is missing or unsafe
 */
export function armsOf(record) {
    const targets = Array.isArray(record.targets) ? record.targets : [];
    if (targets.length === 0) {
        throw new Error('experiment: the entry names no targets');
    }
    return {
        id: checked('id', record.id, ID),
        beforePolicy: checked('beforePolicy', record.beforePolicy ?? 'live', POLICY),
        afterPolicy: checked('afterPolicy', record.afterPolicy ?? 'live', POLICY),
        targets: targets.map((/** @type {unknown} */ t, /** @type {number} */ i) =>
            checked(`targets[${i}]`, t, METRIC),
        ),
    };
}

/**
 * @param {Arms} arms the arms
 * @returns {string} `key=value` lines for `$GITHUB_OUTPUT`
 */
export function outputLines(arms) {
    return [
        `id=${arms.id}`,
        `before-policy=${arms.beforePolicy}`,
        `after-policy=${arms.afterPolicy}`,
        `targets=${arms.targets.join(',')}`,
    ].join('\n');
}
