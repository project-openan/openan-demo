// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** Global test setup: jest-dom matchers, environment shims, DOM cleanup. */
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { installEnvironmentShims, resizeObservers } from './stubs/env.js';

installEnvironmentShims();

afterEach(() => {
    cleanup();
    resizeObservers.clear();
    document.body.innerHTML = '';
    document.documentElement.className = '';
    delete window.__OPENAN_SCENARIO_CASES__;
    delete window.__OPENAN_SCENARIO_CASES_DATA__;
    delete window.__OPENAN_PORTAL_CONTEXT__;
    delete window.__OPENAN_SCENARIO_SHOWCASE_BASE__;
    delete window.__OPENAN_SCENARIO_LANG_SETTER__;
    delete window.__SS_BUILD_V__;
});
