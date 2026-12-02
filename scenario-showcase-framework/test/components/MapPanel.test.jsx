// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** MapPanel — the assurance map: location/route/site data conversion, live
 *  status + KPI tooltips, dispatched-config callouts, the moving marker and
 *  the offline SVG fallback. Leaflet is stubbed, so the assertions are on the
 *  overlay graph the panel asks for, not on tile rendering. */
import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MapPanel from '../../src/components/panels/MapPanel.jsx';
import { pick } from '../utils.jsx';
import { registry, reset, behavior } from '../stubs/leaflet.js';

vi.mock('leaflet', () => import('../stubs/leaflet.js'));

const GEO = {
    center: [31.23, 121.47],
    zoom: 14,
    route: [[31.20, 121.45], [31.22, 121.47], [31.24, 121.49], [31.26, 121.51]],
    sites: [
        { id: 's1', position: [31.20, 121.45], status: 'warn', label: { zh: '起跑点', en: 'Start' }, metrics: { up: 120, stall: 0.8, kqi: 88 } },
        { id: 's2', position: [31.23, 121.48], status: 'bad', label: '中途站', metrics: { up: 90, stall: 2.4, kqi: 61 } },
        { id: 's3', position: [31.26, 121.51], status: 'idle', label: { zh: '终点', en: 'Finish' } },
    ],
};

const CITY = {
    blocks: [{ x: 1, y: 1, w: 4, h: 3 }],
    roads: [{ points: '1,1 2,2' }],
    arteries: [{ points: '0,0 3,3', w: 2 }],
    river: { points: '0,5 9,5', label: { zh: '黄浦江', en: 'River' }, lx: 5, ly: 6, w: 4 },
    parks: [{ points: '10,10 12,10 12,12', label: { zh: '滨江公园', en: 'Park' }, lx: 11, ly: 11 }],
};

const CONFIG = {
    locId: 'shanghai',
    sites: GEO.sites.map((s) => ({ id: s.id, x: 10, y: 20, label: s.label, status: s.status, metrics: s.metrics })),
    route: [{ x: 0, y: 0 }, { x: 10, y: 5 }, { x: 20, y: 10 }],
    city: CITY,
    geo: GEO,
    altLocations: [{
        id: 'london',
        city: { blocks: [{ x: 2, y: 2, w: 3, h: 3 }] },
        sites: [{ id: 's1', x: 5, y: 5, label: { zh: '伦敦主会场', en: 'London venue' }, status: 'good' }],
        route: [{ x: 0, y: 0 }, { x: 8, y: 8 }],
        geo: {
            center: [51.5, -0.12],
            zoom: 12,
            route: [[51.48, -0.14], [51.52, -0.10]],
            sites: [{ id: 's1', position: [51.50, -0.12], status: 'good', label: { zh: '伦敦主会场', en: 'London venue' } }],
        },
    }],
};

const DATA = {
    location: 'shanghai',
    marker: { lat: 31.21, lng: 121.46, x: 5, y: 3, loc: 'shanghai' },
    routeActive: true,
    siteStatus: { s1: 'boost' },
    metrics: { s1: { up: 130, stall: 0.4, kqi: 92 } },
    metricsHist: { s1: [{ up: 110, stall: 1.2, kqi: 80 }] },
    cfgBefore: { s1: { up: 100, kqi: 70 } },
    configs: {
        s1: { zh: '功率 +3dB', en: 'Power +3dB' },
        s2: { zh: '关闭深度节能', en: 'Stop deep sleep' },
    },
};

const renderMap = (props = {}) => render(
    <MapPanel config={CONFIG} data={DATA} isDark pick={pick} progress={40} {...props} />,
);

const tooltips = () => registry.circleMarkers.map((m) => m.tooltip).filter(Boolean);

beforeEach(() => {
    reset();
    behavior.throwOnMap = false;
});

describe('MapPanel — Leaflet map bootstrap', () => {
    it('builds the map from the location geo block and starts on the Esri tiles', () => {
        renderMap();
        expect(registry.maps).toHaveLength(1);
        expect(registry.maps[0].options).toMatchObject({
            center: GEO.center, zoom: 14, scrollWheelZoom: false, zoomControl: false,
        });
        expect(registry.tileLayers[0].url).toContain('arcgisonline.com');
        expect(registry.tileLayers[0].options.maxZoom).toBe(16);
        expect(registry.layerGroups).toHaveLength(3);
    });

    it('fails over to OSM after four tile errors, then gives up to the SVG base', () => {
        const { container } = renderMap();
        // two stacked panes: [0] = SVG base, [1] = Leaflet container
        const pane = (i) => container.querySelectorAll('div[style]')[i];
        expect(pane(0).style.visibility).toBe('hidden');
        expect(pane(1).style.visibility).toBe('visible');

        expect(registry.tileLayers).toHaveLength(1);
        act(() => { for (let i = 0; i < 4; i += 1) registry.tileLayers[0].emit('tileerror'); });
        expect(registry.tileLayers).toHaveLength(2);
        expect(registry.tileLayers[1].url).toContain('tile.openstreetmap.org');
        expect(registry.tileLayers[1].options.className).toBe('ss-osm-dark');
        expect(registry.maps[0].layers).not.toContain(registry.tileLayers[0]);

        act(() => { for (let i = 0; i < 4; i += 1) registry.tileLayers[1].emit('tileerror'); });
        // all sources down → the Leaflet pane is hidden and the SVG base shows
        expect(registry.tileLayers).toHaveLength(2);
        expect(pane(0).style.visibility).toBe('visible');
        expect(pane(1).style.visibility).toBe('hidden');
    });

    it('keeps the SVG base visible when the case has no geo block', () => {
        renderMap({ config: { ...CONFIG, geo: undefined } });
        expect(registry.maps).toHaveLength(0);
        expect(screen.getByText('滨江公园')).toBeInTheDocument();
    });

    it('survives a Leaflet init failure', () => {
        behavior.throwOnMap = true;
        expect(() => renderMap()).not.toThrow();
        expect(screen.getByText('黄浦江')).toBeInTheDocument();
    });

    it('tears the map down on unmount', () => {
        const view = renderMap();
        const map = registry.maps[0];
        view.unmount();
        expect(map.removed).toBe(true);
    });
});

describe('MapPanel — overlays and data conversion', () => {
    it('draws the travelled and remaining route with a fit to the bounds', () => {
        renderMap();

        const routeLines = registry.polylines.filter((p) => p.points.length >= 2 && p.options.color !== '#34d399');
        expect(routeLines.length).toBeGreaterThanOrEqual(2);
        expect(registry.bounds[0].points).toEqual(GEO.route);
        expect(registry.maps[0].fitted).toBeTruthy();
        // the ahead segment keeps the dashed tech look
        expect(routeLines.some((p) => p.options.dashArray === '12 8')).toBe(true);
    });

    it('renders one marker per site, highlighting the checkpoint the race is passing', () => {
        renderMap();
        const siteMarkers = registry.circleMarkers.filter((m) => m.options.radius <= 7.5);
        expect(siteMarkers).toHaveLength(3);

        const halo = registry.circleMarkers.find((m) => m.options.radius === 11);
        expect(halo).toBeTruthy();
        expect(halo.options.className).toBe('ss-pulse-dot');

        // the haloed site is the "current" one and carries the live KPI line
        const currentId = GEO.sites.find((s) => String(s.position) === String(halo.position)).id;
        const currentTip = registry.circleMarkers.find(
            (m) => String(m.position) === String(halo.position) && m.options.radius <= 7.5,
        ).tooltip;
        expect(currentTip).toContain('ss-site-name ss-now');
        expect(currentTip).toContain('当前');
        expect(currentTip).toContain('↑速率');
        expect(currentId).toBeTruthy();
    });

    it('applies the live status override and the localized label', () => {
        renderMap();
        const tips = tooltips().join('\n');
        // s1 is overridden to `boost` (cyan) while its static status is `warn`
        expect(tips).toContain('起跑点');
        expect(tips).toContain('中途站');
        const s1 = registry.circleMarkers.find((m) => (m.tooltip || '').includes('起跑点') && m.options.radius <= 7.5);
        expect(s1.options.fillColor).toBe('#06b6d4');
    });

    it('adds the dispatched-config callouts with numbered before→after deltas', () => {
        renderMap();
        const bubbles = registry.markers
            .map((m) => (m.options.icon || {}).html)
            .filter((html) => html && html.includes('ss-cfg-bubble'));

        expect(bubbles).toHaveLength(2);
        expect(bubbles[0]).toContain('①');
        expect(bubbles[0]).toContain('已下发: 功率 +3dB');
        // s1 has both a frozen before value and a live after value
        expect(bubbles[0]).toContain('ss-cfg-delta');
        expect(bubbles[0]).toContain('100→130Mbps');
        expect(bubbles[1]).toContain('②');
        // leader lines connect the site to the bubble
        expect(registry.polylines.filter((p) => p.options.color === '#34d399')).toHaveLength(2);
    });

    it('shows the dispatched config in the site tooltip too', () => {
        renderMap();
        const tip = registry.circleMarkers.find((m) => (m.tooltip || '').includes('起跑点')).tooltip;
        expect(tip).toContain('已下发: 功率 +3dB');
    });

    it('moves the runner marker along the route as progress advances', () => {
        const { rerender } = renderMap({ progress: 20 });
        const runnerOf = () => registry.markers.filter((m) => ((m.options.icon || {}).html || '').includes('ss-runner'));
        expect(runnerOf()).toHaveLength(1);
        const first = runnerOf()[0].latLng;

        rerender(<MapPanel config={CONFIG} data={DATA} isDark pick={pick} progress={80} />);

        const runners = runnerOf();
        expect(runners).toHaveLength(1);
        expect(runners[0].latLng).not.toEqual(first);
    });

    it('falls back to the bank marker when no race progress is available', () => {
        renderMap({ progress: null });
        const runners = registry.markers.filter((m) => ((m.options.icon || {}).html || '').includes('ss-runner'));
        expect(runners).toHaveLength(1);
        expect(runners[0].latLng).toEqual([DATA.marker.lat, DATA.marker.lng]);
        // the SVG marker mirrors the same position
        expect(document.querySelector('.ss-marker')).toBeTruthy();
    });

    it('removes the marker when neither progress nor a bank marker exists', () => {
        const { rerender } = renderMap({ progress: 30 });
        const runners = () => registry.markers.filter((m) => ((m.options.icon || {}).html || '').includes('ss-runner'));
        expect(runners()).toHaveLength(1);

        rerender(<MapPanel config={CONFIG} data={{}} isDark pick={pick} progress={null} />);
        // the runner layer no longer holds the marker (the stub keeps no registry entry)
        expect(registry.layerGroups[1].layers.some((m) => ((m.options || {}).icon || {}).html?.includes('ss-runner')))
            .toBe(false);
    });

    it('ignores a bank marker tagged with another city', () => {
        renderMap({ progress: null, data: { ...DATA, marker: { lat: 1, lng: 2, loc: 'bangkok' } } });
        const runners = registry.markers.filter((m) => ((m.options.icon || {}).html || '').includes('ss-runner'));
        expect(runners).toHaveLength(0);
    });

    it('drops live metrics when the data belongs to another city', () => {
        renderMap({ data: { ...DATA, loc: 'bangkok' } });
        const tips = tooltips().join('\n');
        // dispatched configs are location-gated; the KPI still comes from the
        // static geo baseline (metrics are only overridden by live data)
        expect(tips).not.toContain('已下发');
        // no status override either → the static statuses stay
        const s1 = registry.circleMarkers.find((m) => (m.tooltip || '').includes('起跑点') && m.options.radius <= 7.5);
        expect(s1.options.fillColor).toBe('#f59e0b');
        // and no config callouts
        expect(registry.markers.filter((m) => ((m.options.icon || {}).html || '').includes('ss-cfg-bubble'))).toHaveLength(0);
    });
});

describe('MapPanel — location switching', () => {
    it('switches the whole map to an alternative location', () => {
        const { rerender } = renderMap();
        expect(registry.maps).toHaveLength(1);

        rerender(<MapPanel config={CONFIG} data={{ location: 'london' }} isDark pick={pick} progress={40} />);

        expect(registry.maps).toHaveLength(2);
        expect(registry.maps[0].removed).toBe(true);
        expect(registry.maps[1].options).toMatchObject({ center: [51.5, -0.12], zoom: 12 });
        expect(tooltips().join('\n')).toContain('伦敦主会场');
        expect(screen.getByText('伦敦主会场')).toBeInTheDocument();
    });

    it('falls back to the base config for an unknown location id', () => {
        renderMap({ data: { location: 'atlantis' } });
        expect(registry.maps[0].options.center).toEqual(GEO.center);
        expect(tooltips().join('\n')).toContain('起跑点');
    });
});

describe('MapPanel — SVG fallback base', () => {
    it('renders the city blocks, roads, river, parks and grid', () => {
        const { container } = renderMap();
        expect(container.querySelectorAll('rect').length).toBeGreaterThanOrEqual(2); // base + block
        expect(screen.getByText('黄浦江')).toBeInTheDocument();
        expect(screen.getByText('滨江公园')).toBeInTheDocument();
        expect(container.querySelectorAll('polyline').length).toBeGreaterThanOrEqual(3);
        expect(container.querySelectorAll('line').length).toBeGreaterThan(5); // grid
    });

    it('highlights the travelled SVG route up to the progress point', () => {
        const { container } = renderMap({ progress: 55 });
        // base route + bright travelled path (two strokes)
        expect(container.querySelectorAll('polyline').length).toBeGreaterThanOrEqual(5);
        expect(container.querySelectorAll('circle').length).toBeGreaterThanOrEqual(4); // waypoints + sites
    });

    it('renders no bright path before the race starts', () => {
        const { container } = renderMap({ progress: 0 });
        const polylines = [...container.querySelectorAll('polyline')].map((p) => p.getAttribute('stroke'));
        expect(polylines.filter((s) => s === '#22c55e')).toHaveLength(0);
    });

    it('styles the SVG for the light theme', () => {
        const { container } = renderMap({ isDark: false });
        expect(container.querySelector('svg[viewBox="0 0 100 62"]')).toBeTruthy();
        expect(container.querySelectorAll('circle').length).toBeGreaterThan(0);
    });

    it('works without a pick function or city decorations', () => {
        renderMap({
            pick: undefined,
            config: { ...CONFIG, altLocations: [] },
            data: {},
        });
        expect(screen.getByText('黄浦江')).toBeInTheDocument();
        expect(screen.getByText('中途站')).toBeInTheDocument();
    });

    it('renders an unlabelled river and park (label is optional)', () => {
        renderMap({
            config: {
                ...CONFIG,
                city: {
                    blocks: [],
                    roads: [],
                    arteries: [],
                    river: { points: '0,5 9,5' },
                    parks: [{ points: '10,10 12,10 12,12' }],
                },
            },
            data: {},
        });
        const svg = document.querySelector('svg[viewBox="0 0 100 62"]');
        // two river strokes, no label text for either decoration
        expect(svg.querySelectorAll('polyline').length).toBeGreaterThanOrEqual(2);
        expect(screen.queryByText('黄浦江')).not.toBeInTheDocument();
        expect(screen.queryByText('滨江公园')).not.toBeInTheDocument();
    });

    it('omits the before→after delta when no metric baseline exists', () => {
        const config = {
            ...CONFIG,
            geo: {
                ...GEO,
                sites: [{ id: 's9', position: [31.21, 121.46], status: 'warn', label: { zh: '无基线站点', en: 'No baseline' } }],
                route: GEO.route,
            },
        };
        renderMap({
            config,
            data: { location: 'shanghai', configs: { s9: { zh: '功率 +3dB', en: 'Power +3dB' } }, cfgBefore: {}, metrics: {} },
        });

        const bubble = registry.markers
            .map((m) => (m.options.icon || {}).html)
            .find((html) => html && html.includes('ss-cfg-bubble'));
        expect(bubble).toContain('已下发: 功率 +3dB');
        expect(bubble).not.toContain('ss-cfg-delta');
    });

    it('handles a config with no sites, route or city at all', () => {
        renderMap({ config: {}, data: {}, progress: null });
        expect(registry.maps).toHaveLength(0);
        expect(document.querySelector('svg[viewBox="0 0 100 62"]')).toBeTruthy();
    });
});
