// Shared command-line parsing for the scripts: integer flags and a table-driven flag loop.
import { fileURLToPath } from 'node:url';

/**
 * @param {string} flag the flag name
 * @param {string | undefined} text the flag's value
 * @param {number} min the smallest allowed value
 * @param {string} usage the usage line appended to the error
 * @returns {number} the value as an integer
 * @throws {Error} when the value is missing, not an integer, or below `min`
 */
export function intValue(flag, text, min, usage) {
    const value = Number(text);
    if (text === undefined || !Number.isInteger(value) || value < min) {
        throw new Error(`${flag} must be an integer >= ${min}, got: ${text}\n${usage}`);
    }
    return value;
}

/**
 * @param {string} key the option key the flag sets
 * @param {number} min the smallest allowed value
 * @param {string} usage the usage line appended to an error
 * @returns {(value: string | undefined, flag: string) => [string, number]} a `valueFlags` parser for an integer flag
 */
export function intFlag(key, min, usage) {
    return (value, flag) => [key, intValue(flag, value, min, usage)];
}

/**
 * @typedef {object} FlagSpec
 * @property {Record<string, (value: string | undefined, flag: string) => [string, any]>} valueFlags flags that take
 *   a value; each parser returns the option key and its parsed value
 * @property {Record<string, string>} [booleanFlags] flags without a value, mapped to the option key they set true
 * @property {Record<string, any>} defaults the starting options
 * @property {string} usage the usage line appended to the unknown-argument error
 */

/**
 * @param {string[]} argv command-line arguments after the script name
 * @param {FlagSpec} spec the accepted flags
 * @returns {Record<string, any>} the defaults with each given flag applied
 * @throws {Error} on an unknown argument, or whatever a value parser throws
 */
export function parseFlags(argv, { valueFlags, booleanFlags = {}, defaults, usage }) {
    const opts = { ...defaults };
    for (let i = 0; i < argv.length; i++) {
        const flag = argv[i];
        if (Object.hasOwn(booleanFlags, flag)) {
            opts[booleanFlags[flag]] = true;
        } else if (Object.hasOwn(valueFlags, flag)) {
            const [key, parsed] = valueFlags[flag](argv[++i], flag);
            opts[key] = parsed;
        } else {
            throw new Error(`unknown argument: ${flag}\n${usage}`);
        }
    }
    return opts;
}

/**
 * Runs a command's body and turns its outcome into a process exit code: 0 when it resolves, and after printing the
 * error's message when it throws, the error's `exitCode` (an integer) or 1.
 * @param {() => Promise<unknown>} run the command body
 * @returns {Promise<number>} the exit code
 */
export async function exitCodeOf(run) {
    try {
        await run();
        return 0;
    } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        const code = /** @type {any} */ (error)?.exitCode;
        return Number.isInteger(code) ? code : 1;
    }
}

/**
 * The entrypoint of a script: when `metaUrl` is the file being run, sets the exit code to what `main` returns, or to 1 after
 * printing the message of an error it throws.
 * @param {string} metaUrl the script's `import.meta.url`
 * @param {() => number | Promise<number>} main the command body
 * @returns {Promise<void>}
 */
export async function runMain(metaUrl, main) {
    if (process.argv[1] !== fileURLToPath(metaUrl)) {
        return;
    }
    try {
        process.exitCode = await main();
    } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
    }
}
