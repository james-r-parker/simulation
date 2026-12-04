// The features-on audit (gate 4 of docs/designs/fair-chase.md, T7d): for every flag in `scripts/flag-ledger.json` that
// belongs to a built feature, is the flag at its adopted default? A flag is `on` at its default, or `off with a Decisions
// reason` (a row of the owning plan's Decisions table names the key and says it is `off`, and the ledger names the
// deleting task), or `FAIL`. A flag with no plan is permanent (a debug switch or a
// trait, not a feature awaiting adoption) and a flag of a plan that is only `Proposed` is not built; both are skipped. Pure:
// the caller reads the files.

/** The verdicts of one flag. */
export const VERDICT = Object.freeze({
    ON: 'on',
    OFF_WITH_REASON: 'off with a Decisions reason',
    FAIL: 'FAIL',
    SKIPPED: 'skipped',
});

/**
 * @param {unknown} value a default
 * @returns {string} how the report prints it (a specialisation field has no top-level default)
 */
const show = (value) => (value === undefined ? 'per specialisation' : JSON.stringify(value));

/** Values of an enum flag that mean the feature is off. */
const OFF_WORDS = new Set(['off', 'none', 'false', 'disabled']);

/**
 * @typedef {object} LedgerEntry
 * @property {string} key the config key
 * @property {string | null} plan the plan that owns the feature, null for a permanent switch
 * @property {string | null} task the plan task that deletes the losing path, null for a permanent switch
 * @property {string} reason why the switch is kept
 */

/**
 * @typedef {object} FlagRow one flag's audit
 * @property {string} key the config key
 * @property {string} verdict one of `VERDICT`
 * @property {string} detail the default and what decided the verdict
 */

/**
 * @param {unknown} value a flag's default
 * @returns {boolean} whether it means the feature is on: `true`, a number above 0, or a word that is not an off word
 */
export function isOn(value) {
    if (typeof value === 'boolean') {
        return value;
    }
    if (typeof value === 'number') {
        return value !== 0;
    }
    return typeof value === 'string' && !OFF_WORDS.has(value);
}

/**
 * @param {string} text a plan document
 * @returns {boolean} whether its status line says the plan is only proposed (nothing of it is built)
 */
export function isProposed(text) {
    const line = text.split('\n').find((candidate) => candidate.startsWith('**Status:**'));
    return line !== undefined && /^\*\*Status:\*\*\s*Proposed\b/.test(line);
}

/** A Decisions row gives a reason for a flag being off only if it says so. */
const SAYS_OFF = /\boff\b/i;

/**
 * @param {string} text a plan document
 * @param {string} key a config key
 * @returns {string | null} the first Decisions-table row that names the key in backticks and says `off` (the whole row), or null:
 *   a row that merely names the key (how it is validated, what it means) is no reason to leave it off
 */
export function decisionRow(text, key) {
    const lines = text.split('\n');
    const start = lines.findIndex((line) => /^## Decisions\s*$/.test(line));
    if (start === -1) {
        return null;
    }
    const rest = lines.slice(start + 1);
    const end = rest.findIndex((line) => line.startsWith('## '));
    const section = end === -1 ? rest : rest.slice(0, end);
    return section.find((line) => line.startsWith('|') && line.includes(`\`${key}\``) && SAYS_OFF.test(line)) ?? null;
}

/**
 * @param {LedgerEntry} entry a ledger entry
 * @param {{defaults: Readonly<Record<string, unknown>>, planText: (plan: string) => string | undefined}} source the config
 *   defaults and a plan's text (undefined when the file is not there)
 * @returns {FlagRow} the flag's audit
 */
export function auditFlag(entry, { defaults, planText }) {
    const { key, plan, task } = entry;
    const row = (/** @type {string} */ verdict, /** @type {string} */ detail) => ({ key, verdict, detail });
    if (plan === null) {
        return row(
            VERDICT.SKIPPED,
            `default ${show(defaults[key])}; permanent switch, not a feature awaiting adoption`,
        );
    }
    const text = planText(plan);
    if (text === undefined) {
        return row(VERDICT.FAIL, `plan ${plan} is not there`);
    }
    if (isProposed(text)) {
        return row(VERDICT.SKIPPED, `${plan} is Proposed: the feature is not built`);
    }
    const value = defaults[key];
    if (isOn(value)) {
        return row(VERDICT.ON, `default ${show(value)}`);
    }
    const reason = decisionRow(text, key);
    if (reason === null) {
        return row(
            VERDICT.FAIL,
            `default ${show(value)} (off), no Decisions row of ${plan} names the key and says why it is off`,
        );
    }
    if (task === null) {
        return row(
            VERDICT.FAIL,
            `default ${show(value)} (off), ${plan} has a reason but the ledger names no deleting task`,
        );
    }
    return row(VERDICT.OFF_WITH_REASON, `default ${show(value)}; ${plan} Decisions, deleted by ${task}`);
}

/**
 * @param {readonly LedgerEntry[]} ledger the parsed ledger
 * @param {Parameters<typeof auditFlag>[1]} source the config defaults and the plans
 * @returns {{rows: FlagRow[], failed: number}} one row per flag and how many are `FAIL`
 */
export function auditFeatures(ledger, source) {
    const rows = ledger.map((entry) => auditFlag(entry, source));
    return { rows, failed: rows.filter((r) => r.verdict === VERDICT.FAIL).length };
}

/**
 * @param {readonly FlagRow[]} rows the audit
 * @returns {string[]} one line per flag, then the totals
 */
export function formatAudit(rows) {
    const width = Math.max(...rows.map((r) => r.key.length));
    const count = (/** @type {string} */ verdict) => rows.filter((r) => r.verdict === verdict).length;
    return [
        ...rows.map((r) => `${r.key.padEnd(width)}  ${r.verdict.padEnd(28)}  ${r.detail}`),
        `${count(VERDICT.ON)} on, ${count(VERDICT.OFF_WITH_REASON)} off with a reason, ${count(VERDICT.FAIL)} FAIL, ${count(VERDICT.SKIPPED)} skipped`,
    ];
}
