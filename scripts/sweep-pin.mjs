#!/usr/bin/env node
// Prints the rules hash and the golden world hashes of a checkout as JSON (`npm run sweep -- --propose` runs it in a
// fresh process on the proposal's worktree, because modules are cached per process).
// Usage: node scripts/sweep-pin.mjs --root <checkout>
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/* v8 ignore start -- runs a whole golden set (minutes); `--propose` is its test */
/**
 * @param {string} root a checkout's root
 * @returns {Promise<{rulesHash: string, cases: string[], shortCases: string[]}>} the hashes at that checkout
 */
export async function pinsAt(root) {
    const load = (/** @type {string} */ path) => import(pathToFileURL(resolve(root, path)).href);
    const { createConfig, rulesHash } = await load('js/sim/config.js');
    const { golden, runGolden } = await load('test/sim/golden-run.js');
    return {
        rulesHash: rulesHash(createConfig()),
        cases: golden.cases.map((/** @type {object} */ c) => runGolden(c)),
        shortCases: golden.shortCases.map((/** @type {object} */ c) => runGolden(c)),
    };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const at = process.argv.indexOf('--root');
    if (at < 0 || process.argv[at + 1] === undefined) {
        console.error('usage: sweep-pin --root <checkout>');
        process.exitCode = 2;
    } else {
        console.log(JSON.stringify(await pinsAt(process.argv[at + 1])));
    }
}
/* v8 ignore stop */
