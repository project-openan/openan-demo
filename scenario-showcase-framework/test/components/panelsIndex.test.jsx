// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** CustomPanelsArea (panels/index.jsx) — the tabbed custom display area: one
 *  tab per configured panel, pluggable panel types and the fallback renderer
 *  for an unregistered type. Leaflet is stubbed (no tiles in jsdom). */
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import CustomPanelsArea, { PANEL_TYPES } from '../../src/components/panels/index.jsx';
import { pick, pickEn } from '../utils.jsx';
import { resize } from '../utils.jsx';

vi.mock('leaflet', () => import('../stubs/leaflet.js'));

const PANELS = [
    {
        id: 'route-map',
        type: 'map',
        title: { zh: '保障地图', en: 'Assurance map' },
        config: {
            sites: [{ id: 's1', x: 10, y: 20, label: { zh: '主会场', en: 'Venue' }, status: 'warn' }],
            route: [{ x: 0, y: 0 }, { x: 40, y: 20 }],
            city: { blocks: [{ x: 1, y: 1, w: 4, h: 3 }] },
        },
    },
    {
        id: 'kqi',
        type: 'chart',
        title: { zh: 'KQI 曲线', en: 'KQI chart' },
        config: { yMin: 0, yMax: 100, series: [{ id: 'kqi', name: { zh: 'KQI', en: 'KQI' }, color: '#22c55e' }] },
    },
    { id: 'mystery', type: 'hologram', title: { zh: '未知面板', en: 'Unknown panel' }, config: {} },
];

const DATA = { 'route-map': { points: {} }, kqi: { points: { kqi: [10, 20] } }, mystery: {} };

const renderPanels = (props = {}) => render(
    <CustomPanelsArea
        tr={(k, zh) => zh}
        pick={pick}
        panels={PANELS}
        data={DATA}
        isDark
        progress={30}
        {...props}
    />,
);

describe('CustomPanelsArea', () => {
    it('renders nothing when the case configures no panels', () => {
        const { container } = renderPanels({ panels: [] });
        expect(container).toBeEmptyDOMElement();
    });

    it('registers the built-in panel types', () => {
        expect(Object.keys(PANEL_TYPES)).toEqual(['map', 'chart']);
        expect(PANEL_TYPES.map.component).toBeTypeOf('function');
        expect(PANEL_TYPES.chart.icon).toBeTypeOf('object');
    });

    it('renders one tab per configured panel and opens the first one', () => {
        renderPanels();
        expect(screen.getByRole('button', { name: /保障地图/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /KQI 曲线/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /未知面板/ })).toBeInTheDocument();
        // the map panel is the active one: its SVG fallback city renders
        expect(screen.getByText('主会场')).toBeInTheDocument();
    });

    it('switches to the chart panel and feeds it the panel data', async () => {
        const { container } = renderPanels();
        await userEvent.click(screen.getByRole('button', { name: /KQI 曲线/ }));
        resize(320, 160);

        expect(container.querySelector('svg[viewBox="0 0 320 160"]')).toBeTruthy();
        expect(screen.getAllByText('KQI').length).toBeGreaterThanOrEqual(1);
    });

    // BUG (asserted as-is): the component renders <FallbackPanel /> without
    // forwarding `type`, so the placeholder shows an empty type name.
    it('falls back to the placeholder renderer for an unregistered panel type', async () => {
        renderPanels();
        await userEvent.click(screen.getByRole('button', { name: /未知面板/ }));

        expect(screen.getByText((_, el) => el?.tagName === 'P'
            && el.textContent === 'panel type “” — no renderer registered')).toBeInTheDocument();
    });

    it('localizes the tab titles', () => {
        renderPanels({ pick: pickEn });
        expect(screen.getByRole('button', { name: /Assurance map/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /KQI chart/ })).toBeInTheDocument();
    });

    it('resets to the first tab when the panel list changes', async () => {
        const { rerender } = renderPanels();
        await userEvent.click(screen.getByRole('button', { name: /KQI 曲线/ }));
        expect(screen.queryByText('主会场')).not.toBeInTheDocument();

        rerender(
            <CustomPanelsArea tr={(k, zh) => zh} pick={pick} panels={[...PANELS]} data={DATA} isDark progress={0} />,
        );
        expect(screen.getByText('主会场')).toBeInTheDocument();
    });

    it('tolerates a panel without data or config', async () => {
        renderPanels({
            panels: [{ id: 'bare', type: 'chart', title: { zh: '空图表', en: 'Bare chart' } }],
            data: {},
        });
        resize(200, 100);
        expect(screen.getByRole('button', { name: /空图表/ })).toBeInTheDocument();
    });
});
