import { describe, expect, it } from 'vitest';
import { createRollingRecorder, SEGMENT_MS, SLICE_MS } from '../../js/app/reel-recorder.js';
import { BITS_PER_SECOND, VP9_MIME, WEBM_MIME } from '../../js/app/reel-format.js';

/** A fake `MediaRecorder` that hands over chunks when told. */
class FakeRecorder {
    static supported = true;
    static made = /** @type {FakeRecorder[]} */ ([]);
    /** @param {any} stream @param {any} options */
    constructor(stream, options) {
        this.stream = stream;
        this.options = options;
        this.started = 0;
        this.stopped = false;
        this.ondataavailable = /** @type {any} */ (null);
        FakeRecorder.made.push(this);
    }
    /** @param {string} type @returns {boolean} whether vp9 is on */
    static isTypeSupported(type) {
        return FakeRecorder.supported && type === VP9_MIME;
    }
    /** @param {number} ms the slice */
    start(ms) {
        this.started = ms;
    }
    stop() {
        this.stopped = true;
    }
    /** @param {any} data a chunk */
    emit(data) {
        this.ondataavailable({ data });
    }
}

/** @returns {any} a recorder over fakes, the clock and the canvas */
function setup() {
    FakeRecorder.made.length = 0;
    FakeRecorder.supported = true;
    const clock = { ms: 0 };
    const stopped = /** @type {boolean[]} */ ([]);
    const canvas = { captureStream: () => ({ getTracks: () => [{ stop: () => stopped.push(true) }] }) };
    const rec = createRollingRecorder({
        MediaRecorder: FakeRecorder,
        now: () => clock.ms,
        makeBlob: (chunks, type) => ({ chunks, type }),
    });
    return { rec, clock, canvas, stopped, fake: () => FakeRecorder.made[0] };
}

/** @param {any} s the setup @param {string} name a chunk's name @returns {void} one more second, one chunk */
function chunk(s, name) {
    s.clock.ms += SLICE_MS;
    s.fake().emit({ size: 1, name });
}

/** @param {any} s the setup @param {number} untilMs the clock to reach @returns {void} a chunk a second from each
 *   recording still running, named by the recording and the second */
function run(s, untilMs) {
    while (s.clock.ms < untilMs) {
        s.clock.ms += SLICE_MS;
        for (const [i, fake] of [...FakeRecorder.made.entries()]) {
            if (!fake.stopped) {
                fake.emit({ size: 1, name: `${i}@${s.clock.ms / SLICE_MS}` });
            }
        }
    }
}

/** @param {any} s the setup @param {number} momentMs a moment @returns {any} its cut with 6 s of pre-roll, asked now */
const cutAt = (s, momentMs) => s.rec.cut({ beforeMs: 6000, agoMs: s.clock.ms - momentMs });

/** @param {any} blob a fake blob @returns {string[]} its chunks' names */
const names = (blob) => blob.chunks.map((/** @type {any} */ c) => c.name);

describe('the rolling recorder', () => {
    it('records a second at a time at the reel bitrate, preferring vp9', () => {
        const s = setup();
        expect(s.rec.start(s.canvas)).toBe(true);
        expect(s.rec.running()).toBe(true);
        expect(s.fake().started).toBe(SLICE_MS);
        expect(s.fake().options).toEqual({ mimeType: VP9_MIME, videoBitsPerSecond: BITS_PER_SECOND });
    });

    it('falls back to plain webm, and starts nothing where it cannot', () => {
        const s = setup();
        FakeRecorder.supported = false;
        s.rec.start(s.canvas);
        expect(s.fake().options.mimeType).toBe(WEBM_MIME);
        expect(createRollingRecorder({ MediaRecorder: undefined, now: () => 0 }).start(s.canvas)).toBe(false);
        expect(s.rec.start({})).toBe(false);
    });

    it('cuts a whole recording from its first chunk, and says where the moment is in it', () => {
        const s = setup();
        s.rec.start(s.canvas);
        expect(cutAt(s, 0)).toBeNull();
        s.fake().emit({ size: 0 });
        s.fake().emit(undefined);
        expect(s.rec.chunks()).toBe(0);
        run(s, 8000);
        const cut = cutAt(s, 7000);
        expect(names(cut.blob)).toEqual(['0@1', '0@2', '0@3', '0@4', '0@5', '0@6', '0@7', '0@8']);
        expect(cut.momentMs).toBe(7000);
        expect(cut.blob.type).toBe(VP9_MIME);
    });

    it('cuts nothing for a moment with less pre-roll than asked', () => {
        const s = setup();
        s.rec.start(s.canvas);
        run(s, 8000);
        expect(cutAt(s, 5999)).toBeNull();
        expect(cutAt(s, 6000)).not.toBeNull();
    });

    it('starts a new recording every segment on the same stream and keeps two at most', () => {
        const s = setup();
        s.rec.start(s.canvas);
        run(s, SEGMENT_MS * 5);
        expect(FakeRecorder.made.length).toBe(6);
        expect(FakeRecorder.made.filter((f) => !f.stopped)).toHaveLength(2);
        expect(new Set(FakeRecorder.made.map((f) => f.stream)).size).toBe(1);
        expect(s.stopped).toEqual([]);
    });

    it('cuts the newest recording that holds the pre-roll, from its own start', () => {
        const s = setup();
        s.rec.start(s.canvas);
        run(s, 35_000);
        // The recordings began at 12 s and 24 s are running; 30 s less 6 s is just in the newer one.
        const late = cutAt(s, 30_000);
        expect(names(late.blob)[0]).toBe('2@25');
        expect(late.momentMs).toBe(6000);
        const early = cutAt(s, 29_999);
        expect(names(early.blob)[0]).toBe('1@13');
        expect(early.momentMs).toBe(17_999);
    });

    it('still covers a moment when its cut is asked for a whole post-roll later', () => {
        const s = setup();
        s.rec.start(s.canvas);
        for (let momentMs = 6000; momentMs <= 60_000; momentMs += SLICE_MS) {
            run(s, momentMs + 5000);
            expect(cutAt(s, momentMs), `moment at ${momentMs}`).not.toBeNull();
        }
    });

    it('stops the recording and the stream and forgets the chunks', () => {
        const s = setup();
        s.rec.start(s.canvas);
        chunk(s, 'head');
        s.rec.stop();
        expect(s.fake().stopped).toBe(true);
        expect(s.stopped).toEqual([true]);
        expect(s.rec.running()).toBe(false);
        expect(cutAt(s, s.clock.ms)).toBeNull();
        s.rec.stop();
    });

    it('drops a chunk the old recording delivers after a restart', () => {
        const s = setup();
        s.rec.start(s.canvas);
        chunk(s, 'old-head');
        const old = s.fake();
        s.rec.stop();
        s.rec.start(s.canvas);
        old.emit({ size: 1, name: 'late' });
        FakeRecorder.made[1].emit({ size: 1, name: 'new-head' });
        s.clock.ms += 7000;
        expect(names(cutAt(s, s.clock.ms).blob)).toEqual(['new-head']);
    });

    it('says whether the recording goes back far enough for a pre-roll', () => {
        const s = setup();
        expect(s.rec.covers(0)).toBe(false);
        s.rec.start(s.canvas);
        s.clock.ms = 5999;
        expect(s.rec.covers(6000)).toBe(false);
        s.clock.ms = 6000;
        expect(s.rec.covers(6000)).toBe(true);
        s.rec.stop();
        expect(s.rec.covers(6000)).toBe(false);
    });

    it('makes a real blob of the chunks by default', () => {
        const s = setup();
        const rec = createRollingRecorder({ MediaRecorder: FakeRecorder, now: () => s.clock.ms });
        rec.start(s.canvas);
        s.fake().emit(new Blob(['ab']));
        s.clock.ms = 6000;
        const { blob } = /** @type {any} */ (rec.cut({ beforeMs: 6000, agoMs: 0 }));
        expect(blob).toBeInstanceOf(Blob);
        expect(blob.size).toBe(2);
    });
});
