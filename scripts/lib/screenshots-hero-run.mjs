// The hero step of `npm run screenshots`: finds the director moment, reaches its start tick, records the clip and makes
// the looping WebP with `ffmpeg`. A shell over the browser, `director:dry` and `ffmpeg` (`npm run screenshots` covers it
// by use); the choices it makes are in `screenshots-hero.mjs`.

/* v8 ignore start -- drives Chrome and ffmpeg; covered by `npm run screenshots`, not by unit tests */
import { execFileSync, spawnSync } from 'node:child_process';
import { statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
    checkHeroSize,
    ffmpegArgs,
    heroMissing,
    heroStartTick,
    HERO_SECONDS,
    pickHeroShot,
} from './screenshots-hero.mjs';
import { openWorld, pauseAtTick, recordClip } from './screenshots-page.mjs';

/** The simulated length the dry run covers, as the plan names it. */
const DRY_TICKS = 30000;
/** Wall seconds to record: the clip plus the frames ffmpeg trims, and the app's recorder stops itself at 15 s. */
const RECORD_SECONDS = HERO_SECONDS + 1.5;

/** @returns {boolean} whether `ffmpeg` runs from the PATH */
export function hasFfmpeg() {
    return spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
}

/**
 * @param {string} backend the backend the app reported
 * @returns {void}
 * @throws {Error} naming what the hero needs and the machine lacks
 */
export function requireHeroMachine(backend) {
    const missing = heroMissing({ backend, hasFfmpeg: hasFfmpeg() });
    if (missing.length > 0) {
        throw new Error(missing.join('\n'));
    }
}

/**
 * @param {number} seed the world seed
 * @returns {{tick: number, kind: string, score: number}} the director's best hero moment over the first 30000 ticks
 */
export function chooseMoment(seed) {
    const json = execFileSync(
        'npm',
        ['run', '--silent', 'director:dry', '--', '--seed', String(seed), '--ticks', String(DRY_TICKS), '--json'],
        {
            encoding: 'utf8',
            maxBuffer: 64 * 1024 * 1024,
        },
    );
    return pickHeroShot(JSON.parse(json)[0].shots);
}

/**
 * Films the moment: a fresh world in TV mode paused 6 s of simulated time before it, recorded as it plays.
 * @param {{browser: import('@playwright/test').Browser, url: string}} session the browser and the app URL
 * @param {{seed: number, out: string, timeoutMs: number}} options the seed, the image directory and the run timeout
 * @returns {Promise<string>} the report line for `hero.webp`
 */
export async function makeHero({ browser, url }, { seed, out, timeoutMs }) {
    const shot = chooseMoment(seed);
    const start = heroStartTick(shot.tick);
    console.log(`hero: ${shot.kind} at tick ${shot.tick} (score ${shot.score}), recording from tick ${start}`);
    const world = await openWorld(browser, { url, seed, tv: true });
    await pauseAtTick(world.page, start, timeoutMs);
    const webm = join(out, 'hero.webm');
    writeFileSync(webm, await recordClip(world.page, RECORD_SECONDS));
    await world.page.close();
    const webp = join(out, 'hero.webp');
    execFileSync('ffmpeg', ffmpegArgs({ input: webm, output: webp }), { stdio: 'ignore' });
    const bytes = statSync(webp).size;
    checkHeroSize(bytes);
    return `${webp} ${(bytes / 1024).toFixed(1)} KB from tick ${start}`;
}
/* v8 ignore stop */
