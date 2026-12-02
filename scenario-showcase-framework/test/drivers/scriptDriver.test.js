// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** ScriptDriver — pure-demo replay: timeline ordering, virtual clock, done
 *  detection and pause/resume semantics. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createScriptDriver } from '../../src/drivers/ScriptDriver.js';

function makeSink() {
    const events = [];
    const progress = [];
    const done = vi.fn();
    const error = vi.fn();
    return {
        events,
        progress,
        done,
        error,
        sink: {
            onEvent: (ev) => events.push(ev),
            onProgress: (p) => progress.push(p),
            onDone: done,
            onError: error,
        },
    };
}

const CASE = {
    script: [
        { at: 0.4, type: 'message', from: 'a', text: 'second' },
        { at: 0.2, type: 'step', id: 's1', status: 'active' },
        { at: 1.0, type: 'panel', panel: 'p1', action: 'set', data: { x: 1 } },
    ],
};

describe('createScriptDriver', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('exposes the script driver kind and the timeline end', () => {
        const driver = createScriptDriver(CASE, makeSink().sink);
        expect(driver.kind).toBe('script');
        expect(driver.endAt).toBe(1.0);
    });

    it('tolerates a case without a script', () => {
        const { sink, progress, done } = makeSink();
        const driver = createScriptDriver({}, sink);
        expect(driver.endAt).toBe(0);
        driver.start();
        vi.advanceTimersByTime(2000);
        expect(progress.at(-1).endAt).toBe(0);
        expect(done).toHaveBeenCalledTimes(1);
    });

    it('replays the timeline in virtual-clock order', async () => {
        const { sink, events } = makeSink();
        const driver = createScriptDriver(CASE, sink);
        driver.start();

        await vi.advanceTimersByTimeAsync(200);
        expect(events).toEqual([
            { at: 0.2, type: 'step', id: 's1', status: 'active' },
        ]);

        await vi.advanceTimersByTimeAsync(1000);
        expect(events.map((e) => e.type)).toEqual(['step', 'message', 'panel']);
    });

    it('reports the virtual clock and the end marker on every tick', async () => {
        const { sink, progress } = makeSink();
        const driver = createScriptDriver(CASE, sink);
        driver.start();

        await vi.advanceTimersByTimeAsync(400);

        expect(progress).toHaveLength(2);
        expect(progress[0]).toEqual({ tSec: 0.2, endAt: 1 });
        expect(progress[1].tSec).toBeCloseTo(0.4);
    });

    it('finishes once, 1.2s after the last event, and stops the timer', async () => {
        const { sink, done } = makeSink();
        const driver = createScriptDriver(CASE, sink);
        driver.start();

        await vi.advanceTimersByTimeAsync(1200);
        expect(done).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(1200);
        expect(done).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(5000);
        expect(done).toHaveBeenCalledTimes(1);
    });

    it('start is idempotent (one interval only)', async () => {
        const { sink, progress } = makeSink();
        const driver = createScriptDriver(CASE, sink);
        driver.start();
        driver.start();
        driver.start();

        await vi.advanceTimersByTimeAsync(200);
        expect(progress).toHaveLength(1);
    });

    it('pause freezes the clock and resume continues from the same point', async () => {
        const { sink, events } = makeSink();
        const driver = createScriptDriver(CASE, sink);
        driver.start();

        await vi.advanceTimersByTimeAsync(200);
        expect(events).toHaveLength(1);

        driver.pause();
        await vi.advanceTimersByTimeAsync(5000);
        expect(events).toHaveLength(1);

        driver.resume();
        await vi.advanceTimersByTimeAsync(200);
        expect(events).toHaveLength(2);
        expect(events[1].text).toBe('second');
    });

    it('stop halts the replay for good', async () => {
        const { sink, events, done } = makeSink();
        const driver = createScriptDriver(CASE, sink);
        driver.start();
        driver.stop();

        await vi.advanceTimersByTimeAsync(10000);
        expect(events).toHaveLength(0);
        expect(done).not.toHaveBeenCalled();
    });

    it('never replays events twice after a resume that follows completion', async () => {
        const { sink, events, done } = makeSink();
        const driver = createScriptDriver(CASE, sink);
        driver.start();

        await vi.advanceTimersByTimeAsync(3000);
        expect(done).toHaveBeenCalledTimes(1);
        expect(events).toHaveLength(3);

        driver.resume();
        await vi.advanceTimersByTimeAsync(3000);
        expect(events).toHaveLength(3);
        expect(done).toHaveBeenCalledTimes(1);
    });
});
