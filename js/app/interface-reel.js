// The scene reel's part of the interface: the reel over the scene counters, a rolling recorder on the canvas, and the
// tiles the Reel tab shows. The recorder starts once the canvas exists and the browser can record; the reel is read once
// a frame (a clock read and a few typed-array compares). With `?reel=1` a moment also frames itself: the follow goes to
// its subject, as the director's would. Reads; never reaches the sim.

import { createReel } from './reel.js';
import { BEFORE_MS } from './reel-format.js';
import { createRollingRecorder } from './reel-recorder.js';
import { NOT_SEEN } from './ui/insights-reel.js';

/** What a scene with no clip reads while a new recording is too young to give one its pre-roll. */
export const COLLECTING = `collecting the first ${BEFORE_MS / 1000} s`;
/** What a scene with no on-screen signature reads (the Scenes tab's words). */
const NO_SIGNAL = 'no live signal';

/**
 * @param {import('./reel.js').Clip} clip a clip
 * @returns {string} its tick, its score and where in it the moment is
 */
function clipStatus({ tick, score, atMs }) {
    const at = atMs === undefined ? '' : `, ${Math.round(atMs / 1000)} s into the clip`;
    return `tick ${tick}, ${score} in 10 s${at}`;
}

/**
 * @param {readonly {id: string, name: string, signal: string | null, genomeId: number, x: number, y: number,
 *   seen: boolean}[]} rows the scene rows (`sceneRows`)
 * @param {(scene: string) => import('./reel.js').Clip | null} clipOf the reel's best clip of a scene
 * @param {boolean} [collecting] whether the recording is still collecting its first pre-roll
 * @returns {import('./ui/insights-reel.js').ReelTile[]} one tile per scene
 */
export function reelTiles(rows, clipOf, collecting = false) {
    return rows.map((row) => {
        const clip = clipOf(row.id);
        const waiting = row.seen ? 'seen, no clip yet' : NOT_SEEN;
        let status = collecting ? COLLECTING : waiting;
        if (row.signal === null) {
            status = NO_SIGNAL;
        } else if (clip !== null) {
            status = clipStatus(clip);
        }
        const live = row.seen ? { kind: 'reel', name: row.name, genomeId: row.genomeId, x: row.x, y: row.y } : null;
        return { id: row.id, name: row.name, status, url: clip?.url ?? null, live };
    });
}

/**
 * @param {Record<string, any>} deps the interface's deps: `now`, `getCamera`, `state`, `getCanvas`, `MediaRecorder`,
 *   `followTarget` and `reelMode`
 * @param {import('./scene-counters.js').SceneCounters} scenes the counters it reads
 * @returns {{tick: (nowMs: number) => void, reset: () => void, collecting: () => boolean,
 *   reel: ReturnType<typeof createReel>, recorder: ReturnType<typeof createRollingRecorder>}} `tick` runs once a frame;
 *   `reset` forgets a world's clips and its recording (the next frame starts a new one); `collecting` says whether the
 *   recording is too young to give a clip its pre-roll
 */
export function createReelPart(deps, scenes) {
    const recorder = createRollingRecorder({ MediaRecorder: deps.MediaRecorder, now: deps.now });
    const reel = createReel({
        scenes,
        recorder,
        onFrame: (moment) =>
            deps.reelMode === true &&
            deps.followTarget?.({ kind: 'reel', genomeId: moment.genomeId, x: moment.x, y: moment.y }),
    });
    let tried = false;
    return {
        reel,
        recorder,
        collecting: () => recorder.running() && !recorder.covers(BEFORE_MS),
        reset() {
            recorder.stop();
            tried = false;
            reel.reset();
        },
        tick(nowMs) {
            const canvas = deps.getCanvas?.() ?? null;
            if (!tried && canvas !== null) {
                tried = true;
                recorder.start(canvas);
            }
            const camera = deps.getCamera();
            reel.note({ nowMs, x: camera.x, y: camera.y, zoom: camera.zoom, followId: deps.state.followId });
        },
    };
}
