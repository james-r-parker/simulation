// What `npm run screenshots` decides before it touches a browser: its arguments, the viewport, the views it captures,
// the ten-and-one step plan from where the world is to the exact tick, and the size limit on each image. Pure, so a
// test pins each. The browser half is `screenshots-page.mjs`.

import { intFlag, parseFlags } from './cli-args.mjs';

/** The viewport of every still: CSS pixels, at a device scale factor of 1. */
export const VIEWPORT = Object.freeze({ width: 1920, height: 1080 });

/** The most a WebP image may weigh, in bytes. */
export const MAX_IMAGE_BYTES = 400 * 1024;

/** The speed the app runs at on the way to the tick (a multiple of 60 ticks a second). */
export const RUN_SPEED = 8;

/** How close to the target the app runs before it pauses and steps: the run overshoots by up to a few frames. */
export const STEP_WINDOW = 200;

/** Ticks one `Shift+Period` press steps. */
export const STEP_BIG = 10;

/**
 * The views, in capture order: the file each writes and the key that opens its drawer (null for the main view, which is
 * captured with every drawer closed).
 * @type {readonly {name: string, file: string, key: string | null}[]}
 */
export const VIEWS = Object.freeze([
    { name: 'overview', file: 'overview.webp', key: null },
    { name: 'charts', file: 'charts.webp', key: 'c' },
    { name: 'inspector', file: 'inspector.webp', key: 'i' },
    { name: 'insights', file: 'insights.webp', key: 'd' },
]);

const USAGE =
    'usage: screenshots [--seed <n>] [--hero-seed <n>] [--tick <n>] [--out <dir>] [--cdp=<url>] [--no-hero] [--headed]\n' +
    '  --seed 7, --hero-seed 3, --tick 20000, --out docs/images; --cdp connects to a running GPU Chrome';

/**
 * @param {string[]} argv the arguments after the script name
 * @returns {string[]} the same with `--flag=value` split into `--flag`, `value`
 */
function splitEquals(argv) {
    return argv.flatMap((arg) => {
        const at = arg.indexOf('=');
        return arg.startsWith('--') && at > 0 ? [arg.slice(0, at), arg.slice(at + 1)] : [arg];
    });
}

/**
 * @typedef {object} ScreenshotArgs
 * @property {number} seed the world seed
 * @property {number} heroSeed the seed of the hero clip's world and of its `director:dry` run
 * @property {number} tick the tick every still is taken at
 * @property {string} out the directory the images go in
 * @property {string} cdp a running Chrome's debugging URL, empty to launch Playwright's Chromium
 * @property {boolean} hero whether to make the hero clip
 * @property {boolean} headed show the browser
 */

/**
 * @param {string[]} argv the arguments after the script name, `--cdp=<url>` or `--cdp <url>`
 * @returns {ScreenshotArgs} the options
 * @throws {Error} on an unknown argument or a bad number
 */
export function parseArgs(argv) {
    return /** @type {ScreenshotArgs} */ (
        parseFlags(splitEquals(argv), {
            valueFlags: {
                '--seed': intFlag('seed', 0, USAGE),
                '--hero-seed': intFlag('heroSeed', 0, USAGE),
                '--tick': intFlag('tick', 1, USAGE),
                '--out': (value) => ['out', String(value)],
                '--cdp': (value) => ['cdp', String(value ?? '')],
            },
            booleanFlags: { '--headed': 'headed' },
            usage: USAGE,
            defaults: { seed: 7, heroSeed: 3, tick: 20000, out: 'docs/images', cdp: '', hero: true, headed: false },
        })
    );
}

/**
 * @param {string[]} argv the arguments
 * @returns {ScreenshotArgs} `parseArgs` with `--no-hero` applied
 */
export function parseWithHero(argv) {
    const hero = !argv.includes('--no-hero');
    return { ...parseArgs(argv.filter((arg) => arg !== '--no-hero')), hero };
}

/**
 * @param {number} tick where the world is now
 * @param {number} target the tick to stop at
 * @returns {{tens: number, ones: number}} how many `Shift+Period` and `Period` presses reach `target` exactly
 * @throws {Error} when the world is already past the target (a paused world cannot go back)
 */
export function stepPlan(tick, target) {
    if (tick > target) {
        throw new Error(`the world is at tick ${tick}, past the target ${target}; it cannot step back`);
    }
    const gap = target - tick;
    return { tens: Math.floor(gap / STEP_BIG), ones: gap % STEP_BIG };
}

/**
 * @param {number} target the tick to reach
 * @returns {number} the tick the run at speed x8 may stop waiting at: `STEP_WINDOW` before the target, never below 0
 */
export function runUntil(target) {
    return Math.max(0, target - STEP_WINDOW);
}

/**
 * @param {{file: string, bytes: number}[]} files the images written and their sizes
 * @returns {void}
 * @throws {Error} naming every file over `MAX_IMAGE_BYTES`
 */
export function checkSizes(files) {
    const over = files.filter((f) => f.bytes > MAX_IMAGE_BYTES);
    if (over.length > 0) {
        const list = over.map((f) => `${f.file} (${f.bytes} bytes)`).join(', ');
        throw new Error(`over the ${MAX_IMAGE_BYTES} byte limit: ${list}`);
    }
}

/**
 * @param {{file: string, bytes: number, tick: number}} image a written image
 * @returns {string} its report line: path, size in KB and the tick it was taken at
 */
export function reportLine({ file, bytes, tick }) {
    return `${file} ${(bytes / 1024).toFixed(1)} KB tick ${tick}`;
}
