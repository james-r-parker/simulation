// The README's images from the command line (`npm run screenshots`): runs the app at a fixed seed and viewport to an
// exact tick and writes `overview`, `charts`, `inspector` and `insights` as WebP, then the hero clip of a director moment
// (docs/designs/v6-tidy-up-and-docs.md, "Screenshots"). A GPU Chrome through `--cdp=<url>` gives the real look;
// Playwright's Chromium draws on SwiftShader.
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowserSession } from './lib/browser-session.mjs';
import { runIfEntrypoint } from './lib/cli-entrypoint.mjs';
import { makeHero, requireHeroMachine } from './lib/screenshots-hero-run.mjs';
import { captureWebp, openWorld, pauseAtTick, selectOldest, showView, tickOf } from './lib/screenshots-page.mjs';
import { checkSizes, parseWithHero, reportLine, VIEWS } from './lib/screenshots-plan.mjs';

export { parseWithHero as parseArgs };

/** The longest the world may take to reach the tick: x8 is 480 ticks a second, and a software path is slower. */
const MIN_TIMEOUT_MS = 180_000;
const MS_PER_TICK = 40;

/* v8 ignore start -- drives Chrome and ffmpeg; covered by `npm run screenshots`, not by unit tests */
/**
 * Captures the four stills of a world paused at the target tick.
 * @param {import('./lib/screenshots-page.mjs').World} world the app, paused at the tick
 * @param {{out: string}} options the directory
 * @returns {Promise<{file: string, bytes: number, tick: number}[]>} the files written
 */
async function captureStills({ page }, { out }) {
    mkdirSync(out, { recursive: true });
    const written = [];
    for (const view of VIEWS) {
        await (view.name === 'inspector' ? selectOldest(page) : showView(page, view));
        const file = resolve(out, view.file);
        writeFileSync(file, await captureWebp(page));
        written.push({ file, bytes: statSync(file).size, tick: await tickOf(page) });
    }
    return written;
}

/**
 * @param {string[]} argv command-line arguments after the script name
 * @returns {Promise<number>} the exit code
 */
export async function main(argv) {
    const args = parseWithHero(argv);
    return withBrowserSession(
        { headed: args.headed, cdp: args.cdp, args: ['--ignore-gpu-blocklist'] },
        async (session) => {
            const out = resolve(args.out);
            const timeoutMs = Math.max(MIN_TIMEOUT_MS, args.tick * MS_PER_TICK);
            const world = await openWorld(session.browser, { url: session.url, seed: args.seed });
            if (args.hero) {
                requireHeroMachine(world.backend());
            }
            await pauseAtTick(world.page, args.tick, timeoutMs);
            const stills = await captureStills(world, { out });
            await world.page.close();
            stills.forEach((image) => console.log(reportLine(image)));
            checkSizes(stills);
            if (args.hero) {
                console.log(await makeHero(session, { seed: args.heroSeed, out, timeoutMs }));
            }
            return 0;
        },
    );
}

await runIfEntrypoint(process.argv[1] === fileURLToPath(import.meta.url), process.argv.slice(2), async (argv) => {
    try {
        return await main(argv);
    } catch (error) {
        console.error(error instanceof Error ? error.message : error);
        return 1;
    }
});
/* v8 ignore stop */
