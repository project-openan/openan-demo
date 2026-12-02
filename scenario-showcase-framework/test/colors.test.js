// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** colors.js / i18n.js — the shared palette + resource tables the whole UI
 *  renders from. Guards the fallback behavior consumers rely on. */
import { describe, expect, it } from 'vitest';
import {
    ACTIVE_CARD,
    AGENT_COLORS,
    GLASS_PANEL,
    KIND_BADGES,
    SITE_STATUS,
    agentColor,
} from '../src/colors.js';
import { I18N_RES } from '../src/i18n.js';

describe('AGENT_COLORS / agentColor', () => {
    it('exposes a full Tailwind class set per accent color', () => {
        const expected = ['avatar', 'chip', 'ring', 'dot', 'glow', 'bubble', 'lane', 'edge', 'border', 'text'];
        for (const key of ['blue', 'indigo', 'emerald', 'amber', 'violet', 'cyan', 'rose']) {
            expect(Object.keys(AGENT_COLORS[key])).toEqual(expected);
            expect(AGENT_COLORS[key].glow).toMatch(/^\d+, \d+, \d+$/);
        }
    });

    it('resolves a known color key', () => {
        expect(agentColor('emerald')).toBe(AGENT_COLORS.emerald);
    });

    it('falls back to blue for unknown or missing keys', () => {
        expect(agentColor('chartreuse')).toBe(AGENT_COLORS.blue);
        expect(agentColor(undefined)).toBe(AGENT_COLORS.blue);
    });
});

describe('layout recipes', () => {
    it('GLASS_PANEL carries light + dark panel recipes', () => {
        expect(GLASS_PANEL).toContain('dark:bg-zinc-900/60');
        expect(GLASS_PANEL).toContain('bg-white');
    });

    it('ACTIVE_CARD is the exec-center selected pattern', () => {
        expect(ACTIVE_CARD).toContain('border-blue-500');
        expect(ACTIVE_CARD).toContain('inset');
    });
});

describe('SITE_STATUS / KIND_BADGES', () => {
    it('labels every site status bilingually with a fill color', () => {
        expect(Object.keys(SITE_STATUS)).toEqual(['good', 'warn', 'bad', 'boost', 'idle']);
        for (const [key, meta] of Object.entries(SITE_STATUS)) {
            expect(meta.fill).toMatch(/^#[0-9a-f]{6}$/);
            expect(meta.label.zh).toBeTruthy();
            expect(meta.label.en).toBeTruthy();
            expect(key).toBeTruthy();
        }
    });

    it('defines badges for every message kind', () => {
        expect(Object.keys(KIND_BADGES)).toEqual(['request', 'response', 'info', 'alert', 'a2at']);
        for (const badge of Object.values(KIND_BADGES)) {
            expect(badge.zh).toBeTruthy();
            expect(badge.en).toBeTruthy();
            expect(badge.cls).toContain('border');
        }
    });
});

describe('I18N_RES', () => {
    it('registers the plugin title and nav key in both languages', () => {
        expect(I18N_RES.en.translation['scenario-showcase:nav.title']).toBe('Scenario Showcase');
        expect(I18N_RES.zh.translation['scenario-showcase:nav.title']).toBe('场景演示');
        expect(I18N_RES.zh.translation['Scenario Showcase']).toBe('场景演示');
    });
});
