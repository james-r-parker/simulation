// The browser half of `npm run screenshots`: opens the app at the fixed viewport, runs it to an exact tick with the
// pause and step keys, selects the oldest living agent, captures each view as WebP and records the hero clip. A
// Playwright shell (`npm run screenshots` covers it by use), so it is not unit tested; every decision with logic is in
// `screenshots-plan.mjs` and `screenshots-hero.mjs`.

/* v8 ignore start -- drives Chrome; covered by `npm run screenshots`, not by unit tests */
import { setMeasurementViewport } from './perf-v6-run.mjs';
import { RUN_SPEED, runUntil, stepPlan, VIEWPORT } from './screenshots-plan.mjs';

const READY_MS = 60_000;
const SETTLE_MS = 700;
const POLL_MS = 50;
/** How long to wait for the app's `RendererReady` log, which names the backend, after the first frame. */
const BACKEND_WAIT_MS = 5000;
/** The page refreshes its tick readout a few times a second, so a paused world reads settled after two equal reads this far apart. */
/** How long the camera takes to glide to a followed agent and to reset. */
const FOLLOW_MS = 4000;
/** Where around the centre of the view to click for the followed agent: the follow frames it there, give or take. */
const PICK_OFFSETS = [
    [0, 0],
    [-42, -8],
    [-20, 0],
    [20, 0],
    [0, -20],
    [0, 20],
];
const STABLE_MS = 700;

/** Keeps the app's clip download in the page: the recorder saves through a link click, which a remote Chrome would write to its own disk. */
const CLIP_HOOK = `
window.__clip = null;
window.__base64 = (blob) =>
    new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.readAsDataURL(blob);
    });
const blobs = new Map();
const make = URL.createObjectURL.bind(URL);
URL.createObjectURL = (blob) => {
    const url = make(blob);
    blobs.set(url, blob);
    return url;
};
const click = HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click = function () {
    const name = this.getAttribute('download') || '';
    if (name.endsWith('.webm')) {
        window.__clip = { name, blob: blobs.get(this.getAttribute('href')) };
        return;
    }
    return click.call(this);
};`;

/**
 * @typedef {object} World
 * @property {import('@playwright/test').Page} page the page
 * @property {() => string} backend the renderer backend the app logged: `webgpu`, `webgl2` or `unknown` before it did
 */

/**
 * @param {import('@playwright/test').Browser} browser the browser
 * @param {{url: string, seed: number, tv?: boolean}} options the app URL, the seed and whether to start in TV mode
 * @returns {Promise<World>} the app at the fixed viewport, running at x8 with its worker started
 */
export async function openWorld(browser, { url, seed, tv = false }) {
    const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
    await setMeasurementViewport(page, VIEWPORT);
    await page.bringToFront();
    await page.addInitScript(CLIP_HOOK);
    let backend = 'unknown';
    page.on('console', async (message) => {
        const first = message.args()[0];
        const value = first ? await first.jsonValue().catch(() => null) : null;
        if (value?.event === 'RendererReady') {
            backend = String(value.backend);
        }
    });
    const query = new URLSearchParams({ seed: String(seed), speed: String(RUN_SPEED) });
    if (tv) {
        query.set('tv', '1');
    }
    await page.goto(`${url}?${query}`);
    await page.waitForFunction(() => /** @type {any} */ (globalThis).__blob?.frames > 0, null, {
        timeout: READY_MS,
        polling: POLL_MS,
    });
    for (let waited = 0; backend === 'unknown' && waited < BACKEND_WAIT_MS; waited += POLL_MS) {
        await page.waitForTimeout(POLL_MS);
    }
    return { page, backend: () => backend };
}

/**
 * The tick of the newest snapshot, from the help drawer's debug line (`tick 12,345`), which the app keeps current while
 * the drawer is closed. `__blob.tick` is the last stats message's tick: it moves only while the world runs, so it
 * cannot read a paused or stepped world.
 * @param {import('@playwright/test').Page} page the page
 * @returns {Promise<number>} the tick, NaN before the first snapshot
 */
export async function tickOf(page) {
    const text = await page.evaluate(() => globalThis.document.querySelector('.help-tick')?.textContent ?? '');
    return Number(text.replace(/\D/g, '')) || Number.NaN;
}

/**
 * @param {import('@playwright/test').Page} page the page
 * @param {number} tick the tick to wait for
 * @returns {Promise<void>} resolves once the app shows exactly that tick
 */
async function waitForTick(page, tick) {
    await page.waitForFunction(
        (t) => Number(globalThis.document.querySelector('.help-tick')?.textContent?.replace(/\D/g, '')) === t,
        tick,
        { timeout: READY_MS, polling: POLL_MS },
    );
}

/**
 * Runs the app to `target - STEP_WINDOW`, pauses, and steps to `target` exactly.
 * @param {import('@playwright/test').Page} page the page, running
 * @param {number} target the tick to stop at
 * @param {number} timeoutMs how long the run may take
 * @returns {Promise<number>} the tick the world is paused at (the target)
 */
export async function pauseAtTick(page, target, timeoutMs) {
    await page.waitForFunction((t) => /** @type {any} */ (globalThis).__blob.tick >= t, runUntil(target), {
        timeout: timeoutMs,
        polling: POLL_MS,
    });
    await page.keyboard.press('Space');
    let tick = await tickOf(page);
    for (;;) {
        await page.waitForTimeout(STABLE_MS);
        const next = await tickOf(page);
        if (next === tick) {
            break;
        }
        tick = next;
    }
    const { tens, ones } = stepPlan(tick, target);
    for (let i = 0; i < tens; i++) {
        tick += 10;
        await page.keyboard.press('Shift+Period');
        await waitForTick(page, tick);
    }
    for (let i = 0; i < ones; i++) {
        tick += 1;
        await page.keyboard.press('Period');
        await waitForTick(page, tick);
    }
    return tick;
}

/**
 * Selects the holder of the world's longest life: the Records tab follows it, and a click on the centre of the canvas
 * (where the follow puts it) picks it and opens the inspector.
 * @param {import('@playwright/test').Page} page the page, paused
 * @returns {Promise<void>}
 * @throws {Error} when the holder is gone, or the inspector did not open
 */
export async function selectOldest(page) {
    await showView(page, { key: 'd' });
    await page.getByRole('tab', { name: 'Records' }).click();
    await page.locator('.insights-row', { hasText: 'longest life' }).click();
    await page.keyboard.press('d');
    await page.waitForTimeout(FOLLOW_MS);
    for (const [dx, dy] of PICK_OFFSETS) {
        await page.mouse.click(VIEWPORT.width / 2 + dx, VIEWPORT.height / 2 + dy);
        await page.waitForTimeout(SETTLE_MS);
        if ((await page.locator('.drawer-inspector.open').count()) > 0) {
            await page.keyboard.press('Home');
            await page.waitForTimeout(FOLLOW_MS);
            return;
        }
    }
    throw new Error('the inspector did not open: the oldest living agent was not found at the centre of the view');
}

/**
 * Captures the page as a PNG and re-encodes it to WebP in the page.
 * @param {import('@playwright/test').Page} page the page
 * @returns {Promise<Buffer>} the WebP bytes
 */
export async function captureWebp(page) {
    const png = await page.screenshot({ type: 'png' });
    const base64 = await page.evaluate(async (data) => {
        const image = await globalThis.createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
        const canvas = globalThis.document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        canvas.getContext('2d')?.drawImage(image, 0, 0);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9));
        return /** @type {any} */ (globalThis).__base64(blob);
    }, png.toString('base64'));
    return Buffer.from(base64, 'base64');
}

/**
 * Opens one view: closes any drawer, then presses the view's key.
 * @param {import('@playwright/test').Page} page the page, paused
 * @param {{key: string | null}} view the view
 * @returns {Promise<void>}
 */
export async function showView(page, { key }) {
    while ((await page.locator('.drawer.open').count()) > 0) {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(SETTLE_MS);
    }
    if (key !== null) {
        await page.keyboard.press(key);
    }
    if (key === 'd') {
        await page.getByRole('tab', { name: 'World' }).click();
    }
    await page.waitForTimeout(SETTLE_MS * 2);
}

/**
 * Resumes from the paused start tick, records until `seconds` of wall time pass (x1 is real time), and returns the WebM.
 * @param {import('@playwright/test').Page} page the page, paused at the hero's start tick
 * @param {number} seconds how long to record
 * @returns {Promise<Buffer>} the clip's bytes
 */
export async function recordClip(page, seconds) {
    for (let speed = RUN_SPEED; speed > 1; speed /= 2) {
        await page.keyboard.press('[');
    }
    await page.keyboard.press('Shift+P');
    await page.keyboard.press('Space');
    await page.waitForTimeout(seconds * 1000);
    await page.keyboard.press('Shift+P');
    await page.waitForFunction(() => /** @type {any} */ (globalThis).__clip !== null, null, { timeout: 30_000 });
    const base64 = await page.evaluate(() =>
        /** @type {any} */ (globalThis).__base64(/** @type {any} */ (globalThis).__clip.blob),
    );
    return Buffer.from(base64, 'base64');
}
/* v8 ignore stop */
