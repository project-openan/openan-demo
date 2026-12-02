// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0
//
//    Licensed under the Apache License, Version 2.0 (the "License"); you may
//    not use this file except in compliance with the License. You may obtain
//    a copy of the License at
//
//         http://www.apache.org/licenses/LICENSE-2.0
//
//    Unless required by applicable law or agreed to in writing, software
//    distributed under the License is distributed on an "AS IS" BASIS, WITHOUT
//    WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the
//    License for the specific language governing permissions and limitations
//    under the License.

// 全局测试环境：真实 i18n 单例（zh 固定）、jest-dom 断言、浏览器 API 替身。
// 网络一律不真发：默认 fetch 返回 503，具体用例用 helpers/http.js 装配路由。
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, vi } from 'vitest'
import { cleanup } from '@testing-library/react'
import i18n from '../src/i18n/index.js'
import { jsonResponse } from './helpers/http.js'

export const UNMOCKED_FETCH_DETAIL = 'fetch-not-mocked'

const ORIGINAL_WARN = console.warn.bind(console)
// React Router v6 在 v7 迁移前的提示与业务行为无关，过滤掉以保持测试输出干净。
const ROUTER_FUTURE_FLAG_WARNING = /React Router Future Flag/

beforeEach(async () => {
  localStorage.clear()
  document.documentElement.removeAttribute('data-theme')
  await i18n.changeLanguage('zh')

  vi.spyOn(console, 'warn').mockImplementation((...args) => {
    if (typeof args[0] === 'string' && ROUTER_FUTURE_FLAG_WARNING.test(args[0])) return
    ORIGINAL_WARN(...args)
  })

  // 默认网络替身：未显式装配路由的请求一律得到可预期失败，不会打真实网络。
  vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ detail: UNMOCKED_FETCH_DETAIL }, 503)))
  vi.stubGlobal('confirm', vi.fn(() => true))
  vi.stubGlobal('alert', vi.fn())
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn(async () => {}) },
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
