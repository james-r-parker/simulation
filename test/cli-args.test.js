import { afterEach, describe, expect, it, vi } from 'vitest';
import { runMain, exitCodeOf, intFlag, intValue, parseFlags } from '../scripts/lib/cli-args.mjs';

const USAGE = 'usage: tool';
/** @type {import('../scripts/lib/cli-args.mjs').FlagSpec} */
const spec = {
    valueFlags: {
        '--n': (/** @type {string | undefined} */ value, /** @type {string} */ flag) => [
            'n',
            intValue(flag, value, 1, USAGE),
        ],
        '--name': (/** @type {string | undefined} */ value) => ['name', String(value)],
    },
    booleanFlags: { '--on': 'on' },
    defaults: { n: 5, name: 'x', on: false },
    usage: USAGE,
};

describe('intValue', () => {
    it('returns an integer at or above the minimum', () => {
        expect(intValue('--n', '3', 1, USAGE)).toBe(3);
        expect(intValue('--n', '0', 0, USAGE)).toBe(0);
    });

    it.each([undefined, 'x', '1.5', '0'])('rejects %s with the flag, minimum, value and usage', (text) => {
        expect(() => intValue('--n', text, 1, USAGE)).toThrow(`--n must be an integer >= 1, got: ${text}\n${USAGE}`);
    });
});

describe('parseFlags', () => {
    it('returns the defaults for no arguments, without mutating them', () => {
        expect(parseFlags([], spec)).toEqual(spec.defaults);
        parseFlags(['--on'], spec);
        expect(spec.defaults.on).toBe(false);
    });

    it('applies value and boolean flags', () => {
        expect(parseFlags(['--n', '7', '--on', '--name', 'bob'], spec)).toEqual({ n: 7, name: 'bob', on: true });
    });

    it('works without boolean flags', () => {
        expect(parseFlags(['--n', '2'], { ...spec, booleanFlags: undefined })).toMatchObject({ n: 2 });
    });

    it('rejects an unknown argument with the usage', () => {
        expect(() => parseFlags(['--nope'], spec)).toThrow(`unknown argument: --nope\n${USAGE}`);
    });

    it('propagates a value parser error', () => {
        expect(() => parseFlags(['--n'], spec)).toThrow(/--n must be an integer/);
    });
});

describe('exitCodeOf', () => {
    it('gives 0 when the body resolves', async () => {
        expect(await exitCodeOf(async () => {})).toBe(0);
    });

    it('gives 1 and prints the message when the body throws', async () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(
            await exitCodeOf(async () => {
                throw new Error('boom');
            }),
        ).toBe(1);
        expect(spy).toHaveBeenCalledWith('boom');
        spy.mockRestore();
    });

    it('prints a thrown value that is not an Error as text', async () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(
            await exitCodeOf(async () => {
                throw 'plain';
            }),
        ).toBe(1);
        expect(spy).toHaveBeenCalledWith('plain');
        spy.mockRestore();
    });
});

describe('intFlag', () => {
    it('parses an integer flag into its key and rejects one under the minimum', () => {
        const parse = intFlag('seeds', 1, 'usage: x');
        expect(parse('4', '--seeds')).toEqual(['seeds', 4]);
        expect(() => parse('0', '--seeds')).toThrow('--seeds must be an integer >= 1');
    });
});

describe('runMain', () => {
    const argv1 = process.argv[1];
    const code = process.exitCode;
    afterEach(() => {
        process.argv[1] = argv1;
        process.exitCode = code;
    });

    it('does nothing when the script is not the one being run', async () => {
        const main = vi.fn(() => 0);
        await runMain('file:///elsewhere.mjs', main);
        expect(main).not.toHaveBeenCalled();
    });

    it('sets the exit code to the main it runs, or 1 after printing what it threw', async () => {
        process.argv[1] = '/tool.mjs';
        await runMain('file:///tool.mjs', async () => 3);
        expect(process.exitCode).toBe(3);
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        await runMain('file:///tool.mjs', () => {
            throw new Error('boom');
        });
        await runMain('file:///tool.mjs', () => Promise.reject('plain'));
        expect(process.exitCode).toBe(1);
        expect(spy.mock.calls).toEqual([['boom'], ['plain']]);
        spy.mockRestore();
    });
});
