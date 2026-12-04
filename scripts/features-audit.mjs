// `npm run features:audit`: gate 4 of docs/designs/fair-chase.md (T7d). Reads scripts/flag-ledger.json and DEFAULTS and prints,
// for every flag of a built feature, `on`, `off with a Decisions reason` or `FAIL`; exits 1 on any FAIL.
// Usage: node scripts/features-audit.mjs [ledger.json]
import { existsSync, readFileSync } from 'node:fs';
import { DEFAULTS } from '../js/sim/config-defaults.js';
import { auditFeatures, formatAudit } from './lib/features-audit.mjs';

const ROOT = new URL('../', import.meta.url);
const LEDGER = new URL('flag-ledger.json', import.meta.url);

/**
 * @param {string | URL} [ledgerPath] the ledger file
 * @param {URL} [root] the repository root the plans are named from
 * @returns {{lines: string[], failed: number}} the report and the number of FAILs
 */
export function runAudit(ledgerPath = LEDGER, root = ROOT) {
    const ledger = JSON.parse(readFileSync(ledgerPath, 'utf8'));
    const planText = (/** @type {string} */ plan) => {
        const path = new URL(plan, root);
        return existsSync(path) ? readFileSync(path, 'utf8') : undefined;
    };
    const { rows, failed } = auditFeatures(ledger, { defaults: DEFAULTS, planText });
    return { lines: formatAudit(rows), failed };
}

/* v8 ignore start -- thin CLI; runAudit is tested, and so is the exit code through a child process */
if (import.meta.main) {
    const { lines, failed } = runAudit(process.argv[2] ?? LEDGER);
    console.log(lines.join('\n'));
    process.exitCode = failed === 0 ? 0 : 1;
}
/* v8 ignore stop */
