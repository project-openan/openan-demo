// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** launchHandshake.js — the cross-origin launcher ping/pong protocol:
 *  focus an already-open window, live-switch its language, or relaunch it in
 *  place when the launch options changed. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installLaunchHandshake } from '../src/launchHandshake.js';

/** jsdom cannot navigate; keep its "Not implemented" console noise out of the
 *  test output while we assert the handshake's own behavior. */
let consoleError;

function ping(data, source) {
    const event = new MessageEvent('message', { data });
    if (source !== undefined) {
        Object.defineProperty(event, 'source', { value: source, configurable: true });
    }
    window.dispatchEvent(event);
}

function fakeLauncher() {
    return { posted: [], postMessage(msg) { this.posted.push(msg); } };
}

beforeEach(() => {
    // The listener lives on the shared jsdom window: install once per file and
    // keep the guard flag set so no suite re-registers a second listener.
    if (!window.__OPENAN_SCENARIO_HANDSHAKE__) installLaunchHandshake();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    window.history.replaceState(null, '', '/');
    delete window.__OPENAN_SCENARIO_LANG_SETTER__;
    vi.restoreAllMocks();
    consoleError = null;
});

describe('installLaunchHandshake', () => {
    it('installs once and marks the window (idempotent side effect)', () => {
        expect(window.__OPENAN_SCENARIO_HANDSHAKE__).toBe(true);
        const launcher = fakeLauncher();
        installLaunchHandshake(); // second call must not add a second listener
        ping({ type: 'openan-scenario-ping', case: 'live-assurance' }, launcher);
        expect(launcher.posted).toHaveLength(1);
    });

    it('answers a ping with a pong carrying the launched case', () => {
        const launcher = fakeLauncher();
        ping({ type: 'openan-scenario-ping', case: 'live-assurance' }, launcher);
        expect(launcher.posted).toEqual([{ type: 'openan-scenario-pong', case: 'live-assurance' }]);
    });

    it('defaults the pong case to an empty string', () => {
        const launcher = fakeLauncher();
        ping({ type: 'openan-scenario-ping' }, launcher);
        expect(launcher.posted).toEqual([{ type: 'openan-scenario-pong', case: '' }]);
    });

    it('ignores messages of other types and pings without a source window', () => {
        const launcher = fakeLauncher();
        ping({ type: 'something-else' }, launcher);
        ping({ type: 'openan-scenario-ping' }, undefined);
        expect(launcher.posted).toEqual([]);
    });

    it('live-switches the page language when the URL is unchanged', () => {
        const setter = vi.fn();
        window.__OPENAN_SCENARIO_LANG_SETTER__ = setter;
        const launcher = fakeLauncher();
        const focus = vi.spyOn(window, 'focus').mockImplementation(() => {});

        ping({ type: 'openan-scenario-ping', lang: 'zh', url: `${window.location.href}` }, launcher);

        expect(setter).toHaveBeenCalledWith('zh');
        expect(focus).toHaveBeenCalled();
    });

    it('treats a hash-only difference as the same launch options', () => {
        const setter = vi.fn();
        window.__OPENAN_SCENARIO_LANG_SETTER__ = setter;
        const launcher = fakeLauncher();

        ping({ type: 'openan-scenario-ping', lang: 'en', url: `${window.location.href}#panel` }, launcher);

        expect(setter).toHaveBeenCalledWith('en');
    });

    it('relaunches itself in place when the launch options changed', () => {
        const setter = vi.fn();
        window.__OPENAN_SCENARIO_LANG_SETTER__ = setter;
        const focus = vi.spyOn(window, 'focus').mockImplementation(() => {});
        const launcher = fakeLauncher();

        ping({ type: 'openan-scenario-ping', lang: 'zh', url: 'http://localhost:3000/?case=other' }, launcher);

        // the pong is sent first, then the page navigates away instead of
        // mutating live state
        expect(launcher.posted).toHaveLength(1);
        expect(setter).not.toHaveBeenCalled();
        expect(focus).not.toHaveBeenCalled();
    });

    it('ignores a language that is neither zh nor en', () => {
        const setter = vi.fn();
        window.__OPENAN_SCENARIO_LANG_SETTER__ = setter;
        const launcher = fakeLauncher();

        ping({ type: 'openan-scenario-ping', lang: 'de' }, launcher);

        expect(setter).not.toHaveBeenCalled();
    });

    it('tolerates a language setter that throws and a dead launcher window', () => {
        window.__OPENAN_SCENARIO_LANG_SETTER__ = () => { throw new Error('unmounted'); };
        const launcher = { postMessage() { throw new Error('window closed'); } };

        expect(() => ping({ type: 'openan-scenario-ping', lang: 'zh' }, launcher)).not.toThrow();
    });

    it('does nothing when the ping has no usable language setter', () => {
        const launcher = fakeLauncher();
        const focus = vi.spyOn(window, 'focus').mockImplementation(() => {});
        ping({ type: 'openan-scenario-ping', lang: 'zh' }, launcher);
        expect(focus).toHaveBeenCalled();
    });
});
