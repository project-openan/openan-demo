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

import '@testing-library/jest-dom/vitest'
import { act, cleanup } from '@testing-library/react'
import { afterAll, afterEach, vi } from 'vitest'

// jsdom 未实现页面导航，而 src/api.js 在 401 时会把 window.location.href 指回 /debug/。
// 这个分支必须被测到，但 jsdom 会把 "Not implemented: navigation" 当作 console.error 噪音输出，
// 因此仅过滤这一条已知的 jsdom 提示，其它 console.error 照常输出。
const JSDOM_NAVIGATION_NOISE = /Not implemented: navigation/
const originalConsoleError = console.error
console.error = (...args) => {
  if (typeof args[0] === 'string' && JSDOM_NAVIGATION_NOISE.test(args[0])) return
  originalConsoleError(...args)
}

afterEach(async () => {
  // 组件里未 await 的 api 调用会在测试结束后的微任务里 setState；在 act 内把它们冲刷干净，
  // 否则 React 会以 "not wrapped in act(...)" 的形式往 stderr 写噪音。
  await act(async () => {
    // api 链路（fetch → text → JSON → setState）有多次 await，多轮微任务才能冲刷完
    for (let i = 0; i < 10; i += 1) await Promise.resolve()
  })
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
  document.documentElement.removeAttribute('data-theme')
})

afterAll(() => {
  console.error = originalConsoleError
})
