// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** Plugin entry points.
 *
 *  - src/index.jsx: the Portal UMD entry — installs the launch handshake and
 *    exports the page as a pure content component.
 *  - src/main.jsx: the standalone dev shell — injects the case index + case
 *    data into window, pins the dark theme and mounts into #root. */
import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('leaflet', () => import('./stubs/leaflet.js'));
vi.mock('three', () => import('./stubs/three.js'));
vi.mock('3d-force-graph', () => import('./stubs/forceGraph3d.js'));
vi.mock('three-spritetext', () => import('./stubs/threeSpriteText.js'));

const jsonResponse = (body, ok = true, status = 200) => ({ ok, status, json: async () => body });

beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState(null, '', '/?lang=zh');
    document.body.innerHTML = '<div id="root"></div>';
    globalThis.fetch = vi.fn(async () => jsonResponse({}, false, 404));
});

afterEach(() => {
    vi.useRealTimers();
    vi.clearAllTimers();
    delete globalThis.fetch;
});

describe('src/index.jsx — Portal plugin entry', () => {
    it('installs the launch handshake and renders the showcase as a content component', async () => {
        const mod = await import('../src/index.jsx');
        expect(window.__OPENAN_SCENARIO_HANDSHAKE__).toBe(true);

        render(<mod.default />);
        await act(async () => { await vi.advanceTimersByTimeAsync(0); });

        // with nothing injected the app reports the failed case load
        expect(screen.getByText('场景配置加载失败')).toBeInTheDocument();
    });
});

describe('src/main.jsx — standalone dev shell', () => {
    it('injects the case sources, pins the dark theme and mounts into #root', async () => {
        await act(async () => {
            await import('../src/main.jsx');
            await vi.advanceTimersByTimeAsync(0);
        });
        // settle the async case load + driver bootstrap
        for (let i = 0; i < 6; i += 1) {
            await act(async () => { await vi.advanceTimersByTimeAsync(0); });
        }

        // the standalone shell wires its own data sources
        expect(window.__OPENAN_SCENARIO_SHOWCASE_BASE__).toBe('./');
        expect(window.__OPENAN_SCENARIO_CASES__).toBeTruthy();
        expect(window.__OPENAN_SCENARIO_CASES_DATA__['live-assurance']).toBeTruthy();
        expect(window.__OPENAN_PORTAL_CONTEXT__).toEqual({ theme: { isDark: true } });
        expect(document.documentElement.classList.contains('dark')).toBe(true);
        expect(document.documentElement.style.colorScheme).toBe('dark');

        // and mounts the showcase page into the provided root
        const root = document.getElementById('root');
        expect(root.querySelector('header')).toBeTruthy();
        expect(root.textContent).toContain('场景演示');

        act(() => { vi.clearAllTimers(); });
    });
});
