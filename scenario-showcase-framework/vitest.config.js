// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/**
 * Vitest configuration — jsdom-based component/unit suite.
 *
 * The plugin's rendering stack pulls in WebGL-bound third-party libraries
 * (three / 3d-force-graph / three-spritetext) and Leaflet, none of which can
 * render inside jsdom. Those modules are replaced per-test with the light
 * stubs under test/stubs/, so the suites exercise the plugin's OWN logic
 * (data shaping, state machines, callbacks, render branches) — never a real
 * 3D scene or a real map.
 *
 * Coverage counts every hand-written source file under src/ (0% for files no
 * test touches) — no silent denominator shrinking.
 */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
    plugins: [react()],
    test: {
        environment: 'jsdom',
        globals: false,
        include: ['test/**/*.test.{js,jsx}'],
        setupFiles: ['./test/setup.js'],
        restoreMocks: true,
        clearMocks: true,
        coverage: {
            provider: 'v8',
            include: ['src/**/*.{js,jsx}'],
            reporter: ['json-summary', 'text-summary'],
            reportsDirectory: 'coverage',
        },
    },
});
