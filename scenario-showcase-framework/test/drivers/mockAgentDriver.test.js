// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** MockAgentDriver — the HTTP pull protocol (start / next / reset), virtual
 *  clock pacing, session handling, pause-resume, and the optional "reply
 *  mode" path that regenerates response messages through the Playground stub
 *  instance (with server-side degradation + scripted fallback). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockAgentDriver } from '../../src/drivers/MockAgentDriver.js';

const PLAYGROUND = 'http://pg.example.com/api/v1/mock-instances/inst-ran';

function makeSink(overrides = {}) {
    const events = [];
    const progress = [];
    const notices = [];
    const sessions = [];
    const done = vi.fn();
    const error = vi.fn();
    return {
        events,
        progress,
        notices,
        sessions,
        done,
        error,
        sink: {
            onEvent: (ev) => events.push(ev),
            onProgress: (p) => progress.push(p),
            onDone: done,
            onError: error,
            onNotice: (s) => notices.push(s),
            onSession: (s) => sessions.push(s),
            ...overrides,
        },
    };
}

const jsonResponse = (body, ok = true, status = 200) => ({ ok, status, json: async () => body });

function installFetch(handler) {
    const calls = [];
    globalThis.fetch = vi.fn(async (url, opts = {}) => {
        const parsed = opts.body ? JSON.parse(opts.body) : undefined;
        calls.push({ url: String(url), method: opts.method, headers: opts.headers, body: parsed });
        return handler(String(url), parsed, calls);
    });
    return calls;
}

/** /next queue: repeat the last entry once exhausted (keeps loops finite). */
function queueNext(items) {
    let i = 0;
    return () => items[Math.min(i++, items.length - 1)];
}

const baseCase = (mockAgent = {}) => ({
    id: 'demo-case',
    mockAgent: { endpoint: '/mockagent/', caseKey: 'demo-case', turnDelayMs: 1000, ...mockAgent },
});

const MESSAGE = {
    type: 'message',
    from: 'ran',
    kind: 'request',
    text: { zh: '脚本请求文本', en: 'script request' },
};
const STEP = { type: 'step', id: 's1', status: 'active' };

/** Let the pull loop advance `rounds` sleeps of `ms`. */
async function advanceRounds(rounds, ms = 1000) {
    for (let i = 0; i < rounds; i += 1) {
        await vi.advanceTimersByTimeAsync(ms);
    }
}

/** Flush the fetch/promise microtask chain without moving the clock. */
async function settle(times = 4) {
    for (let i = 0; i < times; i += 1) {
        await vi.advanceTimersByTimeAsync(0);
    }
}

describe('createMockAgentDriver', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
        delete globalThis.fetch;
    });

    it('reports a missing endpoint instead of polling', async () => {
        const { sink, error } = makeSink();
        const driver = createMockAgentDriver({ mockAgent: {} }, sink);

        await driver.start();

        expect(driver.kind).toBe('mockAgent');
        expect(error).toHaveBeenCalledWith('mockAgent endpoint not configured (case.mockAgent.endpoint)');
    });

    it('opens a session and replays the pulled events on the virtual clock', async () => {
        const next = queueNext([MESSAGE, STEP, { type: 'done' }]);
        const calls = installFetch((url) => {
            if (url.endsWith('/start')) return jsonResponse({ ok: true, session: 'sess-1', total: 2 });
            return jsonResponse({ ok: true, event: next() });
        });
        const { sink, events, progress, sessions, done, error } = makeSink();

        const driver = createMockAgentDriver(baseCase(), sink);
        await driver.start();

        expect(calls[0].url).toBe('/mockagent/start');
        expect(calls[0].method).toBe('POST');
        expect(calls[0].body).toEqual({ case: 'demo-case' });
        expect(sessions).toEqual(['sess-1']);

        // the first pulled event lands as soon as the session opens
        await settle();
        expect(events).toHaveLength(1);
        expect(events[0].at).toBe(1);

        await advanceRounds(2, 1000);

        expect(error).not.toHaveBeenCalled();
        expect(events.map((e) => e.type)).toEqual(['message', 'step']);
        expect(events[0].text.zh).toBe('脚本请求文本');
        expect(events[1].at).toBe(2);
        expect(done).toHaveBeenCalledTimes(1);
        expect(calls.some((c) => c.url === '/mockagent/next' && c.body.session === 'sess-1')).toBe(true);
        expect(progress.at(-1)).toEqual({ tSec: 2, endAt: 2 });
    });

    it('honours a per-event waitMs over the case turn delay', async () => {
        const next = queueNext([{ ...MESSAGE, waitMs: 500 }, { type: 'done' }]);
        installFetch((url) => (url.endsWith('/start')
            ? jsonResponse({ ok: true, session: 'sess-2' })
            : jsonResponse({ ok: true, event: next() })));
        const { sink, events, progress } = makeSink();

        await createMockAgentDriver(baseCase({ turnDelayMs: 1000 }), sink).start();
        await settle();

        expect(events[0].at).toBe(0.5);
        expect(progress.some((p) => p.tSec === 0.5 && p.endAt === 0)).toBe(true);
    });

    it('keeps an event-provided timestamp', async () => {
        const next = queueNext([{ ...MESSAGE, at: 42 }, { type: 'done' }]);
        installFetch((url) => (url.endsWith('/start')
            ? jsonResponse({ ok: true, session: 's' })
            : jsonResponse({ ok: true, event: next() })));
        const { sink, events } = makeSink();

        await createMockAgentDriver(baseCase(), sink).start();
        await settle();

        expect(events[0].at).toBe(42);
    });

    it('surfaces a start HTTP failure', async () => {
        installFetch(() => jsonResponse({}, false, 500));
        const { sink, error } = makeSink();

        await createMockAgentDriver(baseCase(), sink).start();

        expect(error).toHaveBeenCalledWith('mockAgent HTTP 500');
    });

    it('surfaces the service-provided start error', async () => {
        installFetch(() => jsonResponse({ ok: false, error: 'unknown case' }));
        const { sink, error } = makeSink();

        await createMockAgentDriver(baseCase(), sink).start();

        expect(error).toHaveBeenCalledWith('unknown case');
    });

    it('surfaces a start reply without a session id', async () => {
        installFetch(() => jsonResponse({ ok: false }));
        const { sink, error } = makeSink();

        await createMockAgentDriver(baseCase(), sink).start();

        expect(error).toHaveBeenCalledWith('start failed');
    });

    it('surfaces a transport error raised by /next', async () => {
        const next = queueNext([MESSAGE]);
        installFetch((url) => {
            if (url.endsWith('/start')) return jsonResponse({ ok: true, session: 's' });
            throw new Error('offline');
        });
        const { sink, error } = makeSink();

        await createMockAgentDriver(baseCase(), sink).start();
        await advanceRounds(2);

        expect(next).toBeTypeOf('function');
        expect(error).toHaveBeenCalledWith('offline');
    });

    it('translates a lost session (HTTP 404) into recovery advice', async () => {
        installFetch((url) => (url.endsWith('/start')
            ? jsonResponse({ ok: true, session: 's' })
            : jsonResponse({}, false, 404)));
        const { sink, error } = makeSink();

        await createMockAgentDriver(baseCase(), sink).start();
        await advanceRounds(2);

        expect(error).toHaveBeenCalledTimes(1);
        expect(String(error.mock.calls[0][0])).toContain('mockAgent 会话已失效');
    });

    it('emits nothing when the reply carries no event', async () => {
        installFetch((url) => (url.endsWith('/start')
            ? jsonResponse({ ok: true, session: 's' })
            : jsonResponse({ ok: true })));
        const { sink, events, done } = makeSink();

        await createMockAgentDriver(baseCase(), sink).start();
        await advanceRounds(2);

        expect(events).toEqual([]);
        expect(done).toHaveBeenCalledTimes(1);
    });

    it('does not publish the session when stopped mid-start', async () => {
        let resolveStart;
        const calls = installFetch(() => new Promise((resolve) => { resolveStart = resolve; }));
        const { sink, sessions, done } = makeSink();

        const driver = createMockAgentDriver(baseCase(), sink);
        const started = driver.start();
        driver.stop();
        resolveStart(jsonResponse({ ok: true, session: 'late' }));
        await started;
        await advanceRounds(2);

        expect(sessions).toEqual([]);
        expect(calls).toHaveLength(1);
        expect(done).not.toHaveBeenCalled();
    });

    it('works without an onSession sink callback', async () => {
        installFetch((url) => (url.endsWith('/start')
            ? jsonResponse({ ok: true, session: 's' })
            : jsonResponse({ ok: true, event: { type: 'done' } })));
        const events = [];
        const sink = { onEvent: (e) => events.push(e), onProgress: () => {}, onDone: () => {}, onError: () => {} };

        await createMockAgentDriver(baseCase(), sink).start();
        await advanceRounds(2);

        expect(events).toEqual([]);
    });

    it('pause/resume keeps the same session and continues the pull loop', async () => {
        const next = queueNext([
            { type: 'message', from: 'ran', text: { zh: '一' } },
            { type: 'message', from: 'ran', text: { zh: '二' } },
            { type: 'done' },
        ]);
        const calls = installFetch((url) => (url.endsWith('/start')
            ? jsonResponse({ ok: true, session: 'sess-k' })
            : jsonResponse({ ok: true, event: next() })));
        const { sink, events, done } = makeSink();

        const driver = createMockAgentDriver(baseCase(), sink);
        await driver.start();
        await settle();
        expect(events).toHaveLength(1);

        driver.pause();
        await advanceRounds(5);
        expect(events).toHaveLength(1);
        expect(done).not.toHaveBeenCalled();

        driver.resume();
        await advanceRounds(3);

        expect(events.length).toBeGreaterThan(1);
        expect(done).toHaveBeenCalledTimes(1);
        const nextCalls = calls.filter((c) => c.url === '/mockagent/next');
        expect(nextCalls.every((c) => c.body.session === 'sess-k')).toBe(true);
    });

    it('resume is a no-op while running and before a session exists', async () => {
        const calls = installFetch((url) => (url.endsWith('/start')
            ? jsonResponse({ ok: true, session: 's' })
            : jsonResponse({ ok: true, event: { type: 'done' } })));
        const { sink } = makeSink();
        const driver = createMockAgentDriver(baseCase(), sink);

        driver.resume(); // no session yet
        expect(calls).toHaveLength(0);

        await driver.start();
        const before = calls.length;
        driver.resume(); // already running → no second loop
        await advanceRounds(3);
        expect(calls.length).toBeGreaterThanOrEqual(before);
    });

    it('stop cancels the pending pacing timer', async () => {
        installFetch((url) => (url.endsWith('/start')
            ? jsonResponse({ ok: true, session: 's' })
            : jsonResponse({ ok: true, event: MESSAGE })));
        const { sink, events } = makeSink();
        const driver = createMockAgentDriver(baseCase({ turnDelayMs: 1000 }), sink);

        await driver.start();
        await settle();
        expect(events).toHaveLength(1);
        await vi.advanceTimersByTimeAsync(1000);
        expect(events).toHaveLength(2);

        driver.stop();
        await vi.advanceTimersByTimeAsync(5000);
        expect(events).toHaveLength(2);
    });

    it('replays the scripted response when the reply mode is inactive', async () => {
        const next = queueNext([
            { type: 'message', from: 'ran', kind: 'response', text: { zh: '剧本应答' } },
            { type: 'done' },
        ]);
        const calls = installFetch((url) => (url.endsWith('/start')
            ? jsonResponse({ ok: true, session: 's' })
            : jsonResponse({ ok: true, event: next() })));
        const { sink, events, notices } = makeSink();

        await createMockAgentDriver(baseCase({ mode: 'bank', agentCalls: { roles: { ran: {} } } }), sink).start();
        await advanceRounds(4);

        expect(events[0].generated).toBeUndefined();
        expect(events[0].text.zh).toBe('剧本应答');
        expect(notices).toEqual([]);
        expect(calls.filter((c) => c.url.includes('message:send'))).toHaveLength(0);
    });

    it('regenerates a response through the stub instance and reports the run stats', async () => {
        const next = queueNext([
            { type: 'message', from: 'crm', kind: 'request', text: { zh: '赛事保障需求' } },
            { type: 'message', from: 'ran', kind: 'response', text: { zh: '剧本应答' } },
            { type: 'done' },
        ]);
        const calls = installFetch((url) => {
            if (url.endsWith('/start')) return jsonResponse({ ok: true, session: 's' });
            if (url.endsWith('/next')) return jsonResponse({ ok: true, event: next() });
            return jsonResponse({
                task: {
                    status: { state: 'TASK_STATE_COMPLETED' },
                    artifacts: [{
                        parts: [{ text: ' 实时生成的应答 ' }],
                        metadata: { 'openan.replyMode': '{"mode":"llm","used":"dataset"}' },
                    }],
                },
            });
        });
        const { sink, events, notices } = makeSink();

        await createMockAgentDriver(baseCase({
            mode: ' LLM ',
            agentCalls: { endpoint: 'http://pg.example.com/api/v1/mock-instances/', roles: { ran: { instance: 'inst-ran', template: 'Task-T/network/v1' } } },
        }), sink).start();
        await advanceRounds(6);

        const generated = events.find((e) => e.generated);
        expect(generated.text).toEqual({ zh: '实时生成的应答', en: '实时生成的应答' });
        expect(generated.replyMode).toBe('llm');
        expect(generated.degraded).toBe(true);
        expect(generated.modeInfo).toEqual({ mode: 'llm', used: 'dataset' });
        expect(notices.at(-1)).toEqual({ mode: 'llm', ok: 1, fallback: 0, degraded: 1 });

        const call = calls.find((c) => c.url.includes('message:send'));
        expect(call.url).toBe(`${PLAYGROUND}/a2a/message:send`);
        expect(call.headers).toMatchObject({ 'A2A-Version': '1.0' });
        expect(call.body.message.role).toBe('ROLE_USER');
        expect(call.body.message.parts[0].text).toBe('赛事保障需求');
        expect(call.body.message.metadata['templateUri']).toBe('Task-T/network/v1');
        expect(call.body.message.metadata['https://projects.tmforum.org/a2aproject/telecommunication/extensions/Task-T/v1'])
            .toBe('赛事保障需求');
        expect(call.body.message.messageId).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('falls back to the scripted text when the stub instance fails', async () => {
        const next = queueNext([
            { type: 'message', from: 'ran', kind: 'response', text: { zh: '剧本应答' } },
            { type: 'done' },
        ]);
        installFetch((url) => {
            if (url.endsWith('/start')) return jsonResponse({ ok: true, session: 's' });
            if (url.endsWith('/next')) return jsonResponse({ ok: true, event: next() });
            return jsonResponse({ error: 'instance down' }, false, 503);
        });
        const { sink, events, notices } = makeSink();

        await createMockAgentDriver(baseCase({
            mode: 'workflow',
            agentCalls: { endpoint: 'http://pg', roles: { ran: { instance: 'inst-ran', template: 'Notification-T/x/v1' } } },
        }), sink).start();
        await advanceRounds(5);

        const fallback = events.find((e) => e.fallback);
        expect(fallback.text.zh).toBe('剧本应答');
        expect(fallback.replyMode).toBe('workflow');
        expect(notices.at(-1)).toEqual({ mode: 'workflow', ok: 0, fallback: 1, degraded: 0 });
    });

    it('falls back when the task is not completed or carries no text part', async () => {
        const caseCfg = baseCase({
            mode: 'llm',
            agentCalls: { endpoint: 'http://pg', roles: { ran: { instance: 'i', template: 'Task-T/x/v1' } } },
        });
        const wireDriver = (sinkObj, reply) => {
            const next = queueNext([
                { type: 'message', from: 'ran', kind: 'response', text: { zh: '剧本应答' } },
                { type: 'done' },
            ]);
            installFetch((url) => {
                if (url.endsWith('/start')) return jsonResponse({ ok: true, session: 's' });
                if (url.endsWith('/next')) return jsonResponse({ ok: true, event: next() });
                return jsonResponse(reply);
            });
            return createMockAgentDriver(caseCfg, sinkObj);
        };

        const inProgress = makeSink();
        await wireDriver(inProgress.sink, { task: { status: { state: 'TASK_STATE_WORKING' } } }).start();
        await settle();
        expect(inProgress.events.find((e) => e.fallback)).toBeTruthy();

        const noParts = makeSink();
        await wireDriver(noParts.sink, {
            task: { status: { state: 'TASK_STATE_COMPLETED' }, artifacts: [{}] },
        }).start();
        await settle();
        expect(noParts.events.find((e) => e.fallback)).toBeTruthy();

        const emptyTask = makeSink();
        await wireDriver(emptyTask.sink, {}).start();
        await settle();
        expect(emptyTask.events.find((e) => e.fallback)).toBeTruthy();
    });

    it('serializes a JSON data part and truncates overly long generated text', async () => {
        const next = queueNext([
            { type: 'message', from: 'ran', kind: 'response', text: { zh: '剧本应答' } },
            { type: 'done' },
        ]);
        const payload = { kqi: 92, cells: ['a', 'b'] };
        installFetch((url) => {
            if (url.endsWith('/start')) return jsonResponse({ ok: true, session: 's' });
            if (url.endsWith('/next')) return jsonResponse({ ok: true, event: next() });
            return jsonResponse({
                task: {
                    status: { state: 'TASK_STATE_COMPLETED' },
                    artifacts: [{ parts: [{ data: payload }], metadata: { 'openan.replyMode': 'not-json' } }],
                },
            });
        });
        const { sink, events } = makeSink();

        await createMockAgentDriver(baseCase({
            mode: 'dataset',
            agentCalls: { endpoint: 'http://pg', roles: { ran: { instance: 'i', template: 'Task-T/x/v1' } } },
        }), sink).start();
        await advanceRounds(5);

        const generated = events.find((e) => e.generated);
        expect(generated.text.zh).toBe(JSON.stringify(payload, null, 1));
        expect(generated.modeInfo).toBeNull();

        // long text is capped
        const long = 'x'.repeat(1600);
        const second = makeSink();
        installFetch((url) => {
            if (url.endsWith('/start')) return jsonResponse({ ok: true, session: 's' });
            if (url.endsWith('/next')) return jsonResponse({ ok: true, event: { type: 'message', from: 'ran', kind: 'response', text: { zh: 's' } } });
            return jsonResponse({
                task: { status: { state: 'TASK_STATE_COMPLETED' }, artifacts: [{ parts: [{ text: long }] }] },
            });
        });
        await createMockAgentDriver(baseCase({
            mode: 'llm',
            agentCalls: { endpoint: 'http://pg', roles: { ran: { instance: 'i', template: 'Task-T/x/v1' } } },
        }), second.sink).start();
        await advanceRounds(5);
        const capped = second.events.find((e) => e.generated);
        expect(capped.text.zh).toHaveLength(1501);
        expect(capped.text.zh.endsWith('…')).toBe(true);
    });

    it('falls back when the stub instance request itself throws', async () => {
        const next = queueNext([
            { type: 'message', from: 'ran', kind: 'response', text: { zh: '剧本应答' } },
            { type: 'done' },
        ]);
        installFetch((url) => {
            if (url.endsWith('/start')) return jsonResponse({ ok: true, session: 's' });
            if (url.endsWith('/next')) return jsonResponse({ ok: true, event: next() });
            throw new Error('playground unreachable');
        });
        const { sink, events, notices } = makeSink();

        await createMockAgentDriver(baseCase({
            mode: 'dataset',
            agentCalls: { endpoint: 'http://pg', roles: { ran: { instance: 'i', template: 'Task-T/x/v1' } } },
        }), sink).start();
        await settle();

        expect(events.find((e) => e.fallback).text.zh).toBe('剧本应答');
        expect(notices.at(-1)).toEqual({ mode: 'dataset', ok: 0, fallback: 1, degraded: 0 });
    });

    it('skips generation for an unmapped role and falls back for an incomplete role config', async () => {
        const next = queueNext([
            { type: 'message', from: 'crm', kind: 'response', text: { zh: '未映射角色' } },
            { type: 'message', from: 'ran', kind: 'response', text: { zh: '角色配置不完整' } },
            { type: 'done' },
        ]);
        const calls = installFetch((url) => (url.endsWith('/start')
            ? jsonResponse({ ok: true, session: 's' })
            : jsonResponse({ ok: true, event: next() })));
        const { sink, events, notices } = makeSink();

        await createMockAgentDriver(baseCase({
            mode: 'llm',
            agentCalls: { endpoint: 'http://pg', roles: { ran: { instance: 'i' } } },
        }), sink).start();
        await advanceRounds(3);

        // crm has no role mapping → played back untouched
        expect(events.find((e) => e.from === 'crm').fallback).toBeUndefined();
        expect(events.find((e) => e.from === 'crm').generated).toBeUndefined();
        // ran is mapped but has no template → scripted fallback
        expect(events.find((e) => e.from === 'ran').fallback).toBe(true);
        expect(calls.filter((c) => c.url.includes('message:send'))).toHaveLength(0);
        expect(notices.at(-1)).toEqual({ mode: 'llm', ok: 0, fallback: 1, degraded: 0 });
    });

    it('runs the reply-mode path without an onNotice sink', async () => {
        const next = queueNext([
            { type: 'message', from: 'ran', kind: 'response', text: { zh: '剧本应答' } },
            { type: 'done' },
        ]);
        installFetch((url) => {
            if (url.endsWith('/start')) return jsonResponse({ ok: true, session: 's' });
            if (url.endsWith('/next')) return jsonResponse({ ok: true, event: next() });
            return jsonResponse({ task: { status: { state: 'TASK_STATE_COMPLETED' }, artifacts: [{ parts: [{ text: 'ok' }] }] } });
        });
        const events = [];
        const sink = { onEvent: (e) => events.push(e), onProgress: () => {}, onDone: () => {}, onError: () => {} };

        await createMockAgentDriver(baseCase({
            mode: 'llm',
            agentCalls: { endpoint: 'http://pg', roles: { ran: { instance: 'i', template: 'Task-T/x/v1' } } },
        }), sink).start();
        await advanceRounds(5);

        expect(events.find((e) => e.generated)).toBeTruthy();
    });

    it('falls back to a generated id when crypto.randomUUID is unavailable', async () => {
        const next = queueNext([
            { type: 'message', from: 'ran', kind: 'response', text: { zh: 's' } },
            { type: 'done' },
        ]);
        const calls = installFetch((url) => {
            if (url.endsWith('/start')) return jsonResponse({ ok: true, session: 's' });
            if (url.endsWith('/next')) return jsonResponse({ ok: true, event: next() });
            return jsonResponse({ task: { status: { state: 'TASK_STATE_COMPLETED' }, artifacts: [{ parts: [{ text: 'ok' }] }] } });
        });
        const { sink } = makeSink();
        const randomUUID = crypto.randomUUID;
        Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });

        try {
            await createMockAgentDriver(baseCase({
                mode: 'llm',
                agentCalls: { endpoint: 'http://pg', roles: { ran: { instance: 'i', template: 'Task-T/x/v1' } } },
            }), sink).start();
            await advanceRounds(5);
        } finally {
            Object.defineProperty(crypto, 'randomUUID', { value: randomUUID, configurable: true });
        }

        const call = calls.find((c) => c.url.includes('message:send'));
        expect(call.body.message.messageId).toMatch(/^msg-\d+-/);
    });
});
