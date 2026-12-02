// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** ChartPanel — the SVG line chart fed by script `push` events: legend values,
 *  windowed series, clamped y values and the ResizeObserver-driven viewBox. */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ChartPanel from '../../src/components/panels/ChartPanel.jsx';
import { pick, pickEn, resize } from '../utils.jsx';
import { triggerResize } from '../stubs/env.js';

const CONFIG = {
    yMin: 0,
    yMax: 100,
    series: [
        { id: 'kqi', name: { zh: 'KQI', en: 'KQI' }, color: '#22c55e', fill: true },
        { id: 'stall', name: '卡顿率', color: '#f59e0b' },
    ],
};

const renderChart = (props = {}) => render(
    <ChartPanel
        config={CONFIG}
        data={{ points: { kqi: [80, 84, 88], stall: [3, 2, 1] } }}
        isDark
        pick={pick}
        {...props}
    />,
);

describe('ChartPanel', () => {
    it('renders the legend with the latest value per series before layout', () => {
        renderChart();
        expect(screen.getByText('KQI')).toBeInTheDocument();
        expect(screen.getByText('88')).toBeInTheDocument();
        expect(screen.getByText('卡顿率')).toBeInTheDocument();
        expect(screen.getByText('1')).toBeInTheDocument();
        expect(document.querySelector('svg')).toBeNull();
    });

    it('draws the chart once the container reports a size', () => {
        const { container } = renderChart();
        resize(320, 180);

        const svg = container.querySelector('svg');
        expect(svg).toBeTruthy();
        expect(svg.getAttribute('viewBox')).toBe('0 0 320 180');

        // one polyline per series + gradient definitions + y grid labels
        expect(container.querySelectorAll('polyline')).toHaveLength(2);
        expect(container.querySelectorAll('linearGradient')).toHaveLength(2);
        expect(container.querySelectorAll('text')).toHaveLength(5 + 2); // y labels + live values
        // the filled series gets an area polygon, the other one does not
        expect(container.querySelectorAll('polygon')).toHaveLength(1);
    });

    it('clamps values into the configured y-range', () => {
        const { container } = renderChart({
            data: { points: { kqi: [-20, 400], stall: [] } },
        });
        resize(320, 180);

        const line = container.querySelectorAll('polyline')[0];
        const ys = line.getAttribute('points').trim().split(' ').map((p) => Number(p.split(',')[1]));
        // PAD_T = 8 top, PAD_B = 8 bottom → 400 clamps to 8, -20 clamps to 172
        expect(ys[0]).toBeCloseTo(172);
        expect(ys[1]).toBeCloseTo(8);
    });

    it('skips a series without data points', () => {
        const { container } = renderChart({ data: { points: {} } });
        resize(320, 180);
        expect(container.querySelectorAll('polyline')).toHaveLength(0);
        expect(container.querySelectorAll('text')).toHaveLength(5);
    });

    it('windows the series to the last 24 points', () => {
        const many = Array.from({ length: 40 }, (_, i) => i);
        const { container } = renderChart({ data: { points: { kqi: many, stall: [] } } });
        resize(320, 180);

        const line = container.querySelector('polyline');
        expect(line.getAttribute('points').trim().split(' ')).toHaveLength(24);
        // the live label repeats the newest value in the legend and at the tip
        expect(screen.getAllByText('39').length).toBeGreaterThanOrEqual(2);
    });

    it('keeps the same size object when the reported size does not change', () => {
        const { container } = renderChart();
        resize(320, 180);
        const before = container.querySelector('svg').getAttribute('viewBox');
        resize(320, 180);
        expect(container.querySelector('svg').getAttribute('viewBox')).toBe(before);
    });

    it('renders in light mode and without a pick function', () => {
        const { container } = renderChart({
            isDark: false,
            pick: undefined,
            data: { points: { kqi: [50], stall: [] } },
        });
        resize(300, 150);
        expect(container.querySelector('svg')).toBeTruthy();
        expect(screen.getByText('KQI')).toBeInTheDocument();
    });

    it('picks English series names', () => {
        renderChart({ pick: pickEn });
        expect(screen.getByText('KQI')).toBeInTheDocument();
    });

    it('renders without a ResizeObserver implementation', () => {
        const original = globalThis.ResizeObserver;
        delete globalThis.ResizeObserver;
        try {
            renderChart();
            expect(document.querySelector('svg')).toBeNull();
        } finally {
            globalThis.ResizeObserver = original;
        }
    });

    it('defaults the y-range when the config omits it', () => {
        const { container } = renderChart({ config: { series: CONFIG.series }, data: { points: { kqi: [50] } } });
        resize(320, 180);
        const ys = container.querySelectorAll('text');
        expect(ys[0].textContent).toBe('100');
        expect(ys[4].textContent).toBe('0');
    });
});
