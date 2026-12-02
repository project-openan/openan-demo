// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/**
 * jsdom environment shims shared by every suite.
 *
 * ResizeObserver is not implemented in jsdom; ChartPanel and WorkflowGraph3D
 * gate real rendering on it, so the stub lets a test push a synthetic content
 * rect and observe the resulting DOM. Instances are tracked so tests can drive
 * them explicitly rather than relying on layout.
 */
export const resizeObservers = new Set();

class ResizeObserverStub {
    constructor(callback) {
        this.callback = callback;
        this.elements = [];
        resizeObservers.add(this);
    }

    observe(el) {
        this.elements.push(el);
    }

    unobserve(el) {
        this.elements = this.elements.filter((e) => e !== el);
    }

    disconnect() {
        this.elements = [];
        resizeObservers.delete(this);
    }

    /** Deliver one entry with the given content box size. */
    trigger(width, height) {
        this.callback([{ contentRect: { width, height, top: 0, left: 0, bottom: height, right: width } }], this);
    }
}

export function installEnvironmentShims() {
    if (typeof globalThis.ResizeObserver === 'undefined') {
        globalThis.ResizeObserver = ResizeObserverStub;
    }
    // jsdom has no canvas backend; the 3D view only uses 2D contexts to paint
    // additive glow sprites, so a no-op 2D context is enough to keep its own
    // texture-cache logic under test.
    if (typeof HTMLCanvasElement !== 'undefined') {
        const stubGradient = () => ({ addColorStop() {} });
        HTMLCanvasElement.prototype.getContext = function getContext() {
            return {
                createRadialGradient: stubGradient,
                createLinearGradient: stubGradient,
                fillRect() {},
                clearRect() {},
                set fillStyle(_v) {},
                get fillStyle() { return ''; },
            };
        };
    }
    if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
        window.matchMedia = (query) => ({
            matches: false,
            media: query,
            onchange: null,
            addListener() {},
            removeListener() {},
            addEventListener() {},
            removeEventListener() {},
            dispatchEvent() { return false; },
        });
    }
}

/** Trigger every live ResizeObserver with the given size. */
export function triggerResize(width, height) {
    for (const ro of [...resizeObservers]) ro.trigger(width, height);
}
