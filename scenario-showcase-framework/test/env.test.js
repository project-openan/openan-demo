// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** env.js — plugin base resolution, language detection, i18n registration and
 *  localized field picking (portal context vs. standalone fallbacks). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    absoluteUrl,
    detectLang,
    ensureI18n,
    getPortalI18n,
    getPortalTheme,
    pickLang,
    resolvePluginBase,
} from '../src/env.js';

const originalUrl = 'http://localhost:3000/';

beforeEach(() => {
    window.history.replaceState(null, '', '/');
    localStorage.clear();
});

afterEach(() => {
    delete document.currentScript;
    vi.restoreAllMocks();
});

describe('resolvePluginBase', () => {
    // NOTE: the override is resolved with `new URL('.', override)`, so only an
    // ABSOLUTE override wins; the standalone shell's relative './' fails to
    // parse and silently falls through to the fixed deployment path.
    it('ignores a relative override (new URL rejects a relative base)', () => {
        window.__OPENAN_SCENARIO_SHOWCASE_BASE__ = './';
        Object.defineProperty(document, 'currentScript', { value: null, configurable: true });
        expect(resolvePluginBase()).toBe('/plugins/scenario-showcase/');
    });

    it('resolves an absolute override to its directory URL', () => {
        window.__OPENAN_SCENARIO_SHOWCASE_BASE__ = 'http://localhost:3000/plugins/scenario-showcase/';
        expect(resolvePluginBase()).toBe('http://localhost:3000/plugins/scenario-showcase/');
    });

    it('treats a slash-less absolute override as a file and keeps its parent', () => {
        window.__OPENAN_SCENARIO_SHOWCASE_BASE__ = 'http://localhost:3000/plugins/scenario-showcase';
        expect(resolvePluginBase()).toBe('http://localhost:3000/plugins/');
    });

    it('ignores a blank override and falls back to the deployment path', () => {
        window.__OPENAN_SCENARIO_SHOWCASE_BASE__ = '   ';
        Object.defineProperty(document, 'currentScript', { value: null, configurable: true });
        expect(resolvePluginBase()).toBe('/plugins/scenario-showcase/');
    });

    it('uses the script that loaded the bundle when it is served over http(s)', () => {
        Object.defineProperty(document, 'currentScript', {
            value: { src: 'https://portal.example.com/plugins/scenario-showcase/index.js' },
            configurable: true,
        });
        expect(resolvePluginBase()).toBe('https://portal.example.com/plugins/scenario-showcase/');
    });

    it('rejects a non-http(s) script origin and stays on the fixed deployment path', () => {
        Object.defineProperty(document, 'currentScript', {
            value: { src: 'blob:http://localhost:3000/1234-5678' },
            configurable: true,
        });
        expect(resolvePluginBase()).toBe('/plugins/scenario-showcase/');
    });

    it('survives an override that cannot be parsed as a URL', () => {
        window.__OPENAN_SCENARIO_SHOWCASE_BASE__ = '::::not a url::::';
        expect(resolvePluginBase()).toBe('/plugins/scenario-showcase/');
    });
});

describe('absoluteUrl', () => {
    it('joins a reference onto the plugin base', () => {
        expect(absoluteUrl('http://localhost:3000/plugins/x/', 'cases.json'))
            .toBe('http://localhost:3000/plugins/x/cases.json');
    });

    it('returns the raw reference when it cannot be resolved', () => {
        expect(absoluteUrl('not a base', 'cases/a.json')).toBe('cases/a.json');
    });
});

describe('getPortalI18n / getPortalTheme', () => {
    it('returns the portal i18n instance when the host provides one', () => {
        window.__OPENAN_PORTAL_CONTEXT__ = { i18n: { language: 'en' } };
        expect(getPortalI18n()).toEqual({ language: 'en' });
    });

    it('returns null without a portal context', () => {
        expect(getPortalI18n()).toBeNull();
        expect(getPortalTheme()).toBeNull();
    });

    it('tolerates a host context whose property access throws', () => {
        Object.defineProperty(window, '__OPENAN_PORTAL_CONTEXT__', {
            configurable: true,
            get() { throw new Error('context detached'); },
        });
        try {
            expect(getPortalI18n()).toBeNull();
            expect(getPortalTheme()).toBeNull();
        } finally {
            delete window.__OPENAN_PORTAL_CONTEXT__;
        }
    });

    it('returns a theme only when it carries a boolean isDark flag', () => {
        window.__OPENAN_PORTAL_CONTEXT__ = { theme: { isDark: true } };
        expect(getPortalTheme()).toEqual({ isDark: true });

        window.__OPENAN_PORTAL_CONTEXT__ = { theme: { isDark: 'yes' } };
        expect(getPortalTheme()).toBeNull();

        window.__OPENAN_PORTAL_CONTEXT__ = {};
        expect(getPortalTheme()).toBeNull();
    });
});

describe('detectLang', () => {
    it('follows an explicit ?lang= launcher parameter', () => {
        window.history.replaceState(null, '', '/?lang=zh-CN');
        expect(detectLang()).toBe('zh');
        window.history.replaceState(null, '', '/?lang=EN');
        expect(detectLang()).toBe('en');
    });

    it('follows the portal i18n language, including the languages[] fallback', () => {
        window.__OPENAN_PORTAL_CONTEXT__ = { i18n: { resolvedLanguage: 'zh-Hans' } };
        expect(detectLang()).toBe('zh');

        window.__OPENAN_PORTAL_CONTEXT__ = { i18n: { language: 'en-US' } };
        expect(detectLang()).toBe('en');

        window.__OPENAN_PORTAL_CONTEXT__ = { i18n: { languages: ['zh'] } };
        expect(detectLang()).toBe('zh');
    });

    it('falls back to the stored portal preference (lang / i18nextLng)', () => {
        localStorage.setItem('lang', 'zh-TW');
        expect(detectLang()).toBe('zh');

        localStorage.clear();
        localStorage.setItem('i18nextLng', 'en-GB');
        expect(detectLang()).toBe('en');
    });

    it('falls back to the browser language', () => {
        Object.defineProperty(window.navigator, 'language', { value: 'zh-CN', configurable: true });
        expect(detectLang()).toBe('zh');

        Object.defineProperty(window.navigator, 'language', { value: 'fr-FR', configurable: true });
        expect(detectLang()).toBe('en');
    });

    it("defaults to 'en' when nothing is available", () => {
        Object.defineProperty(window.navigator, 'language', { value: undefined, configurable: true });
        window.__OPENAN_PORTAL_CONTEXT__ = { i18n: {} };
        expect(detectLang()).toBe('en');
    });
});

describe('ensureI18n', () => {
    it('registers every language bundle into the portal i18next instance', () => {
        const addResourceBundle = vi.fn();
        window.__OPENAN_PORTAL_CONTEXT__ = { i18n: { addResourceBundle } };
        const resources = { en: { translation: { a: 'A' } }, zh: { translation: { a: '甲' } } };

        expect(ensureI18n(resources)).toBe(true);
        // The bundle is registered verbatim: a `{ translation: … }` shaped
        // resource therefore lands one level too deep (see product notes).
        expect(addResourceBundle).toHaveBeenCalledWith('en', 'translation', { translation: { a: 'A' } }, true, true);
        expect(addResourceBundle).toHaveBeenCalledWith('zh', 'translation', { translation: { a: '甲' } }, true, true);
    });

    it('reports false when the host has no i18next instance', () => {
        expect(ensureI18n({ en: {} })).toBe(false);
        window.__OPENAN_PORTAL_CONTEXT__ = { i18n: {} };
        expect(ensureI18n({ en: {} })).toBe(false);
    });

    it('swallows a host i18n failure instead of breaking bootstrap', () => {
        window.__OPENAN_PORTAL_CONTEXT__ = {
            i18n: { addResourceBundle() { throw new Error('frozen'); } },
        };
        expect(ensureI18n({ en: { translation: {} } })).toBe(false);
    });
});

describe('pickLang', () => {
    const bilingual = { zh: '中文', en: 'English' };

    it('returns an empty string for nullish values', () => {
        expect(pickLang('zh', null)).toBe('');
        expect(pickLang('en', undefined)).toBe('');
    });

    it('passes plain strings through untouched', () => {
        expect(pickLang('zh', 'plain')).toBe('plain');
    });

    it('picks the requested language with a cross-language fallback', () => {
        expect(pickLang('zh', bilingual)).toBe('中文');
        expect(pickLang('en', bilingual)).toBe('English');
        expect(pickLang('zh', { en: 'only-en' })).toBe('only-en');
        expect(pickLang('en', { zh: 'only-zh' })).toBe('only-zh');
        expect(pickLang('en', {})).toBe('');
    });

    it('stringifies non-string primitives', () => {
        expect(pickLang('en', 42)).toBe('42');
    });
});
