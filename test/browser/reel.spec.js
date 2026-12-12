// Browser specs for the scene reel (docs/designs/ambient-display.md, Phases 6 and 8). The first runs the script's own
// flow, on the smoke's session, over a 6000-tick world of seed 1 at x8 (12 s of recording: a clip needs 6 s
// before its moment): it writes `reel.json` and a file for each clip it lists, at least one; which scenes show is not
// asserted. The second guarantees a scene: the
// reel and its recorder run on a canvas that draws the time as black and white blocks, a scene is counted 22 s in, and the
// clip cut for it is decoded and read back frame by frame. SMOKE_URL is set by scripts/browser-smoke.sh.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import { runReel } from '../../scripts/reel.mjs';

/** A made-up origin the fixture test serves this repository's `js/` on: no server is involved. */
const ORIGIN = 'http://reel.fixture';
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
/** When the scene happens, in ms of recording: late enough that its 10 s window starts after the first chunk. */
const MOMENT_MS = 22_000;

test('the reel runs a 6000-tick world and writes reel.json and its clips', async ({ page }) => {
    test.setTimeout(120_000);
    const baseUrl = process.env.SMOKE_URL;
    if (!baseUrl) {
        throw new Error('SMOKE_URL is not set: run scripts/browser-smoke.sh');
    }
    const out = mkdtempSync(join(tmpdir(), 'reel-spec-'));
    try {
        const file = await runReel(page, {
            baseUrl,
            args: { seed: 1, ticks: 6000, out, config: null, policy: 'map-elites-v6', headed: false },
        });
        expect(file).toBe(join(out, 'reel.json'));
        const manifest = JSON.parse(readFileSync(file, 'utf8'));
        expect(manifest).toMatchObject({ seed: 1, ticks: 6000, recording: true, config: {}, championsHash: null });
        expect(manifest.rulesHash).toMatch(/^[0-9a-f]{16}$/);
        expect(manifest.endTick).toBeGreaterThanOrEqual(6000);
        expect(manifest.clips.length).toBeGreaterThan(0);
        for (const clip of manifest.clips) {
            expect(clip.atMs).toBeGreaterThanOrEqual(6000);
            expect(Object.keys(clip).sort()).toEqual(['atMs', 'file', 'scene', 'score', 'tick']);
            expect(existsSync(join(out, clip.file)), `${clip.file} was written`).toBe(true);
        }
    } finally {
        rmSync(out, { recursive: true, force: true });
    }
});

/**
 * Runs in the page: draws the time, counts a scene at `momentMs` and waits for the reel's clip of it.
 * @param {number} momentMs when the scene happens
 * @returns {Promise<{moment: number, atMs: number, url: string}>} the time code drawn at the moment, and the clip
 */
async function recordClip(momentMs) {
    const { document, MediaRecorder, requestAnimationFrame } = /** @type {any} */ (globalThis);
    const load = (/** @type {string} */ name) => import(`/js/app/${name}.js`);
    const [{ createReel }, { createRollingRecorder }, counters] = await Promise.all(
        ['reel', 'reel-recorder', 'scene-counters'].map(load),
    );
    const scenes = counters.createSceneCounters();
    counters.resetSceneCounters(scenes, { layout: {}, info: {} });
    const canvas = document.body.appendChild(document.createElement('canvas'));
    Object.assign(canvas, { width: 320, height: 180 });
    const context = canvas.getContext('2d');
    const recorder = createRollingRecorder({ MediaRecorder, now: () => performance.now() });
    recorder.start(canvas);
    const reel = createReel({ scenes, recorder });
    const began = performance.now();
    let moment = -1;
    return new Promise((resolve) => {
        const frame = () => {
            const nowMs = performance.now();
            const code = Math.floor((nowMs - began) / 100);
            for (let bit = 0; bit < 10; bit++) {
                const on = (code >> bit) & 1;
                context.fillStyle = on ? '#fff' : '#000';
                context.fillRect(bit * 32, 0, 32, 90);
                context.fillStyle = on ? '#000' : '#fff';
                context.fillRect(bit * 32, 90, 32, 90);
            }
            if (moment < 0 && nowMs - began >= momentMs) {
                moment = code;
                counters.bumpScene(scenes, counters.SCENE_AT.call, { tick: 100, genome: 1, x: 0, y: 0 });
            }
            reel.note({ nowMs, x: 0, y: 0, zoom: 1, followId: 0 });
            const clip = reel.clipOf('call');
            if (clip !== null) {
                resolve({ moment, atMs: clip.atMs, url: clip.url });
            } else {
                requestAnimationFrame(frame);
            }
        };
        requestAnimationFrame(frame);
    });
}

/**
 * Runs in the page: plays a clip through and reads the time code off each frame the decoder shows.
 * @param {string} url the clip
 * @returns {Promise<{error: string | null, frames: {at: number, code: number | null}[]}>} the media time of each frame
 *   and its code, null for a frame whose two rows do not mirror each other (a garbled picture)
 */
async function decodeClip(url) {
    const { document } = /** @type {any} */ (globalThis);
    const video = document.body.appendChild(document.createElement('video'));
    Object.assign(video, { muted: true, src: url });
    const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 180 });
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const frames = /** @type {{at: number, code: number | null}[]} */ ([]);
    const read = () => {
        context.drawImage(video, 0, 0, 320, 180);
        let code = 0;
        for (let bit = 0; bit < 10; bit++) {
            const [top, bottom] = [45, 135].map(
                (/** @type {number} */ y) => context.getImageData(bit * 32 + 16, y, 1, 1).data[0],
            );
            if (Math.abs(top - bottom) < 128) {
                return null;
            }
            code |= (top > bottom ? 1 : 0) << bit;
        }
        return code;
    };
    return new Promise((resolve) => {
        const onFrame = (/** @type {number} */ _, /** @type {{mediaTime: number}} */ meta) => {
            frames.push({ at: meta.mediaTime, code: read() });
            video.requestVideoFrameCallback(onFrame);
        };
        video.addEventListener('ended', () => resolve({ error: null, frames }));
        video.addEventListener('error', () => resolve({ error: String(video.error?.message), frames }));
        video.requestVideoFrameCallback(onFrame);
        video.playbackRate = 4;
        void video.play();
    });
}

/**
 * @param {import('@playwright/test').Page} page a fresh page, served an empty document and this repository's `js/`
 * @returns {Promise<void>}
 */
async function openFixture(page) {
    await page.route(`${ORIGIN}/**`, (route) => {
        const { pathname } = new URL(route.request().url());
        return pathname === '/'
            ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' })
            : route.fulfill({ contentType: 'text/javascript', path: join(ROOT, pathname) });
    });
    await page.goto(`${ORIGIN}/`);
}

test('a clip cut long into a recording decodes with the scene between its pre-roll and post-roll', async ({ page }) => {
    test.setTimeout(90_000);
    await openFixture(page);
    const clip = await page.evaluate(recordClip, MOMENT_MS);
    const { error, frames } = await page.evaluate(decodeClip, clip.url);
    expect(error).toBeNull();
    expect(frames.filter((f) => f.code === null)).toEqual([]);
    const codes = frames.map((f) => Number(f.code));
    const gaps = codes.slice(1).map((code, i) => code - codes[i]);
    // Codes are tenths of a second: no hole in the picture, 6 s before the moment and 4 s (bar a chunk) after it.
    expect(Math.max(...gaps)).toBeLessThanOrEqual(15);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(0);
    expect(codes[0]).toBeLessThanOrEqual(clip.moment - 60);
    expect(codes.at(-1)).toBeGreaterThanOrEqual(clip.moment + 35);
    // The clip says where the moment is in it.
    const at = frames.findIndex((f) => f.at >= clip.atMs / 1000);
    expect(Math.abs(codes[at] - clip.moment)).toBeLessThanOrEqual(10);
});
