// What the hero clip of `npm run screenshots` decides without a browser: which director moment it films, the tick to
// start from, what the machine must have, and the `ffmpeg` command that makes the looping WebP. Pure. The browser half
// is `screenshots-page.mjs`.

/** The moment kinds a hero may film, the three the plan names first and the kinds that read as the same event. */
export const HERO_KINDS = Object.freeze(['pack-kill', 'kill', 'smoke-escape', 'first-kill', 'escape']);

/** The hero's length in simulated seconds, and the ticks that is at 60 a second. */
export const HERO_SECONDS = 6;
export const HERO_LEAD_TICKS = HERO_SECONDS * 60;

/** The hero's width in pixels and the most its file may weigh in bytes. */
export const HERO_WIDTH = 960;
export const HERO_MAX_BYTES = 3 * 1024 * 1024;

/**
 * @param {{tick: number, kind: string, score: number}[]} shots the director's shots for a run
 * @returns {{tick: number, kind: string, score: number}} the highest-scoring shot of a hero kind; the earliest on a tie
 * @throws {Error} naming the kinds seen when none is a hero kind
 */
export function pickHeroShot(shots) {
    const pool = shots.filter((s) => HERO_KINDS.includes(s.kind));
    if (pool.length === 0) {
        const seen = [...new Set(shots.map((s) => s.kind))].join(', ') || 'none';
        throw new Error(`no ${HERO_KINDS.join(', ')} shot to film; the director chose: ${seen}`);
    }
    return pool.reduce((best, s) =>
        s.score > best.score || (s.score === best.score && s.tick < best.tick) ? s : best,
    );
}

/**
 * @param {number} shotTick the tick of the shot
 * @returns {number} the tick to start recording at: `HERO_SECONDS` of simulated time before it, never below 0
 */
export function heroStartTick(shotTick) {
    return Math.max(0, shotTick - HERO_LEAD_TICKS);
}

/**
 * @param {{backend: string, hasFfmpeg: boolean}} machine the renderer backend the page reports and whether `ffmpeg` runs
 * @returns {string[]} what is missing, one sentence each; empty when the hero can be made
 */
export function heroMissing({ backend, hasFfmpeg }) {
    const missing = [];
    if (backend !== 'webgpu') {
        missing.push(
            `the hero needs the WebGPU backend but the app runs on ${backend}; connect a GPU Chrome with --cdp=<url>`,
        );
    }
    if (!hasFfmpeg) {
        missing.push('the hero needs ffmpeg on the PATH to make the animated WebP; install it or pass --no-hero');
    }
    return missing;
}

/**
 * @param {{input: string, output: string}} files the recorded WebM and the WebP to write
 * @returns {string[]} the `ffmpeg` arguments: the first `HERO_SECONDS`, `HERO_WIDTH` wide, 15 frames a second, looping
 */
export function ffmpegArgs({ input, output }) {
    return [
        '-y',
        '-i',
        input,
        '-t',
        String(HERO_SECONDS),
        '-vf',
        `fps=15,scale=${HERO_WIDTH}:-1:flags=lanczos`,
        '-loop',
        '0',
        '-c:v',
        'libwebp',
        '-quality',
        '70',
        '-compression_level',
        '6',
        output,
    ];
}

/**
 * @param {number} bytes the animated WebP's size
 * @returns {void}
 * @throws {Error} when it is over `HERO_MAX_BYTES`
 */
export function checkHeroSize(bytes) {
    if (bytes > HERO_MAX_BYTES) {
        throw new Error(`hero.webp is ${bytes} bytes, over the ${HERO_MAX_BYTES} byte limit`);
    }
}
