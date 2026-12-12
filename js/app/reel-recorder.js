// The reel's rolling recorder. A WebM can only be decoded from a keyframe on, and `MediaRecorder` neither says where its
// keyframes are nor takes a request for one, so a clip is never stitched out of chunks: it is a whole recording from its
// first chunk. A new `MediaRecorder` starts on the same canvas stream every `SEGMENT_MS`, and the oldest stops once the
// next one is that old, so two run at most and one of them always reaches far enough back for a clip's pre-roll. A cut
// takes the newest recording that does, and says how far into it the moment is. Each recording owns its chunks, so a
// chunk a stopped one delivers late reaches no other (a new world starts a new recording). The encoders run off the
// frame loop: the loop only reads the clock.

import { BITS_PER_SECOND, VP9_MIME, WEBM_MIME } from './reel-format.js';

/** Chunk length in ms: how far behind the clock the recorded data may be. */
export const SLICE_MS = 1000;
/** A new recording starts this often. It must cover a clip's pre-roll, post-roll and last chunk (11 s). */
export const SEGMENT_MS = 12_000;

/**
 * @typedef {{recorder: any, startedAt: number, chunks: any[]}} Recording one `MediaRecorder` and what it delivered
 */

/**
 * @param {{MediaRecorder: any, now: () => number, stream: any, mime: string}} source what to record with
 * @param {() => void} onChunk hears each chunk, after it is stored
 * @returns {Recording} a recording that has started
 */
function record({ MediaRecorder, now, stream, mime }, onChunk) {
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: BITS_PER_SECOND });
    const own = { recorder, startedAt: now(), chunks: /** @type {any[]} */ ([]) };
    recorder.ondataavailable = (/** @type {{data?: {size: number}}} */ e) => {
        if (e.data?.size) {
            own.chunks.push(e.data);
            onChunk();
        }
    };
    recorder.start(SLICE_MS);
    return own;
}

/**
 * Starts the next recording when one is due and stops the oldest once its successor can stand in for it.
 * @param {Recording[]} live the recordings running, oldest first
 * @param {number} nowMs the clock
 * @param {() => Recording} next starts a recording
 * @returns {void}
 */
function rotate(live, nowMs, next) {
    const newest = live.at(-1);
    if (newest === undefined) {
        return;
    }
    if (nowMs - newest.startedAt >= SEGMENT_MS) {
        live.push(next());
    }
    while (live.length > 1 && nowMs - live[1].startedAt >= SEGMENT_MS) {
        live.shift()?.recorder.stop();
    }
}

/**
 * @param {{MediaRecorder: any, now: () => number, makeBlob?: (chunks: any[], type: string) => any}} deps the
 *   `MediaRecorder` constructor (absent where unsupported), the clock in ms and how a blob is made
 * @returns {{start: (canvas: any) => boolean, cut: (ask: {beforeMs: number, agoMs: number}) =>
 *   ({blob: any, momentMs: number} | null), stop: () => void, running: () => boolean,
 *   covers: (ms: number) => boolean, chunks: () => number}} `start` begins on a canvas and says whether it could;
 *   `covers` says whether a recording goes back `ms`; `cut` returns a clip holding `beforeMs` before the moment `agoMs`
 *   ago, with the moment's offset in it, or null when no recording reaches that far; `stop` ends the recordings
 */
export function createRollingRecorder({ MediaRecorder, now, makeBlob = (chunks, type) => new Blob(chunks, { type }) }) {
    /** @type {Recording[]} */
    let live = [];
    /** @type {any} */
    let stream = null;
    let mime = WEBM_MIME;
    const open = () => record({ MediaRecorder, now, stream, mime }, () => rotate(live, now(), open));
    return {
        running: () => live.length > 0,
        covers: (ms) => live.length > 0 && now() - live[0].startedAt >= ms,
        chunks: () => live.reduce((n, r) => n + r.chunks.length, 0),
        start(canvas) {
            if (typeof MediaRecorder !== 'function' || typeof canvas?.captureStream !== 'function') {
                return false;
            }
            mime = MediaRecorder.isTypeSupported?.(VP9_MIME) ? VP9_MIME : WEBM_MIME;
            stream = canvas.captureStream(30);
            live = [open()];
            return true;
        },
        cut({ beforeMs, agoMs }) {
            const momentAt = now() - agoMs;
            const from = live.findLast((r) => r.chunks.length > 0 && momentAt - r.startedAt >= beforeMs);
            return from === undefined
                ? null
                : { blob: makeBlob([...from.chunks], mime), momentMs: momentAt - from.startedAt };
        },
        stop() {
            for (const { recorder } of live) {
                recorder.stop();
            }
            for (const track of stream?.getTracks?.() ?? []) {
                track.stop();
            }
            live = [];
            stream = null;
        },
    };
}
