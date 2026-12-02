// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/**
 * Minimal `3d-force-graph` stand-in.
 *
 * The real library needs WebGL. The plugin only ever uses the API surface
 * below to configure the scene and to hand in data-accessor callbacks, so the
 * stub records every configuration call plus the created instances — tests
 * then invoke the recorded accessors (linkColor / linkWidth / …) directly and
 * assert the values the component computed.
 */
import { Scene } from './three.js';

export const instances = [];

const CHAIN_PROPS = [
    'backgroundColor',
    'nodeRelSize',
    'nodeLabel',
    'nodeThreeObject',
    'linkCurvature',
    'linkColor',
    'linkWidth',
    'linkOpacity',
    'linkDirectionalParticles',
    'linkDirectionalParticleWidth',
    'linkDirectionalParticleColor',
    'linkDirectionalParticleSpeed',
    'linkDirectionalArrowLength',
    'linkDirectionalArrowRelPos',
    'linkDirectionalArrowColor',
    'onEngineStop',
];

function makeInstance(el) {
    const props = {};
    const calls = [];
    const scene = new Scene();
    const controls = {
        autoRotate: false,
        autoRotateSpeed: 1,
        listeners: {},
        addEventListener(event, cb) {
            (this.listeners[event] = this.listeners[event] || []).push(cb);
        },
        emit(event) {
            (this.listeners[event] || []).forEach((cb) => cb());
        },
    };
    const instance = {
        el,
        props,
        calls,
        scene,
        controls,
        graphData(data) {
            if (!arguments.length) return props.graphData;
            props.graphData = data;
            calls.push(['graphData', data]);
            return instance;
        },
        refresh() {
            calls.push(['refresh']);
            return instance;
        },
        zoomToFit(ms, factor) {
            calls.push(['zoomToFit', ms, factor]);
            return instance;
        },
        cameraPosition(pos) {
            calls.push(['cameraPosition', pos]);
            return instance;
        },
        scene() {
            return scene;
        },
        controls() {
            return controls;
        },
        width(w) {
            calls.push(['width', w]);
            return instance;
        },
        height(h) {
            calls.push(['height', h]);
            return instance;
        },
        d3Force(name) {
            calls.push(['d3Force', name]);
            return {
                name,
                strength(v) {
                    calls.push(['strength', name, v]);
                    return this;
                },
            };
        },
        _destructor() {
            calls.push(['_destructor']);
        },
        /** Helpers for assertions. */
        callNames() {
            return calls.map((c) => c[0]);
        },
        callsFor(name) {
            return calls.filter((c) => c[0] === name);
        },
    };
    CHAIN_PROPS.forEach((name) => {
        instance[name] = (...args) => {
            if (args.length) {
                props[name] = args[0];
                calls.push([name, args[0]]);
                return instance;
            }
            return props[name];
        };
    });
    instances.push(instance);
    return instance;
}

export function resetInstances() {
    instances.length = 0;
}

export function lastInstance() {
    return instances[instances.length - 1];
}

/** Set by a test to simulate a WebGL-less environment (mount must fall back). */
export const behavior = { throwOnCreate: false };

export default function ForceGraph3D() {
    return (el) => {
        if (behavior.throwOnCreate) throw new Error('WebGL context unavailable');
        return makeInstance(el);
    };
}
