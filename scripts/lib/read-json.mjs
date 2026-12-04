// Reading a JSON data file so that a malformed one fails naming the file (docs/designs/improvement-loop.md, Delivery
// requirements, Logging and diagnostics).
import { readFileSync } from 'node:fs';

/**
 * @param {string} path a JSON file
 * @returns {any} its contents
 * @throws {Error} naming the file when it cannot be read or is not JSON
 */
export function readJsonNamed(path) {
    try {
        return JSON.parse(readFileSync(path, 'utf8'));
    } catch (error) {
        throw new Error(`${path}: ${/** @type {Error} */ (error).message}`, { cause: error });
    }
}
