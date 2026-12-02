// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** drivers/index.js — the driver factory picks the driver from the case config
 *  and both drivers expose the same normalized sink interface. */
import { describe, expect, it, vi } from 'vitest';
import { createDriver } from '../../src/drivers/index.js';

const sink = () => ({
    onEvent: vi.fn(),
    onProgress: vi.fn(),
    onDone: vi.fn(),
    onError: vi.fn(),
});

describe('createDriver', () => {
    it('builds the pure-demo script driver by default', () => {
        expect(createDriver({ script: [] }, sink()).kind).toBe('script');
        expect(createDriver({ driver: 'script' }, sink()).kind).toBe('script');
    });

    it('builds the mockAgent driver when the case asks for it', () => {
        expect(createDriver({ driver: 'mockAgent', mockAgent: {} }, sink()).kind).toBe('mockAgent');
    });

    it('handles a missing case definition', () => {
        expect(createDriver(undefined, sink()).kind).toBe('script');
        expect(createDriver(null, sink()).kind).toBe('script');
    });

    it('exposes the lifecycle API both drivers must implement', () => {
        for (const driver of [createDriver({}, sink()), createDriver({ driver: 'mockAgent', mockAgent: {} }, sink())]) {
            expect(typeof driver.start).toBe('function');
            expect(typeof driver.stop).toBe('function');
            expect(typeof driver.pause).toBe('function');
            expect(typeof driver.resume).toBe('function');
        }
    });
});
