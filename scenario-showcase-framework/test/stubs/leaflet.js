// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/**
 * Minimal `leaflet` stand-in.
 *
 * Leaflet needs real layout + tile network access; jsdom provides neither. The
 * stub records the whole overlay graph (map, tile layers and their error
 * handlers, polylines, circle markers with tooltip HTML, markers, div icons) so
 * MapPanel's data conversion and status/label logic can be asserted instead of
 * the drawing itself.
 */

export const registry = {
    maps: [],
    tileLayers: [],
    polylines: [],
    circleMarkers: [],
    markers: [],
    layerGroups: [],
    bounds: [],
};

export function reset() {
    Object.keys(registry).forEach((k) => { registry[k].length = 0; });
    behavior.throwOnMap = false;
}

export const behavior = { throwOnMap: false };

function makeLayerGroup() {
    const group = {
        layers: [],
        addTo(map) { map.layers.push(group); return group; },
        addLayer(layer) { group.layers.push(layer); return group; },
        removeLayer(layer) {
            const i = group.layers.indexOf(layer);
            if (i >= 0) group.layers.splice(i, 1);
            return group;
        },
        clearLayers() { group.layers.length = 0; return group; },
    };
    registry.layerGroups.push(group);
    return group;
}

const L = {
    map(el, options) {
        if (behavior.throwOnMap) throw new Error('leaflet: container detached');
        const handlers = {};
        const map = {
            el,
            options,
            layers: [],
            removed: false,
            handlers,
            on(event, cb) { (handlers[event] = handlers[event] || []).push(cb); return map; },
            addLayer(layer) { map.layers.push(layer); return map; },
            removeLayer(layer) {
                const i = map.layers.indexOf(layer);
                if (i >= 0) map.layers.splice(i, 1);
                return map;
            },
            fitBounds(bounds, opts) { map.fitted = { bounds, opts }; return map; },
            remove() { map.removed = true; },
        };
        registry.maps.push(map);
        return map;
    },

    tileLayer(url, options) {
        const layer = {
            url,
            options,
            handlers: {},
            addedTo: null,
            on(event, cb) { (layer.handlers[event] = layer.handlers[event] || []).push(cb); return layer; },
            emit(event) { (layer.handlers[event] || []).forEach((cb) => cb({})); },
            addTo(map) { layer.addedTo = map; map.layers.push(layer); return layer; },
        };
        registry.tileLayers.push(layer);
        return layer;
    },

    layerGroup: makeLayerGroup,

    latLngBounds(points) {
        const bounds = { points };
        registry.bounds.push(bounds);
        return bounds;
    },

    polyline(points, options) {
        const line = { points, options };
        registry.polylines.push(line);
        return line;
    },

    circleMarker(position, options) {
        const marker = {
            position,
            options,
            tooltip: null,
            tooltipOptions: null,
            bindTooltip(html, opts) { marker.tooltip = html; marker.tooltipOptions = opts; return marker; },
        };
        registry.circleMarkers.push(marker);
        return marker;
    },

    marker(position, options) {
        const marker = {
            position,
            options,
            latLng: position,
            setLatLng(next) { marker.latLng = next; marker.position = next; return marker; },
        };
        registry.markers.push(marker);
        return marker;
    },

    divIcon(options) {
        return { ...options, isDivIcon: true };
    },
};

export default L;
