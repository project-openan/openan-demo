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

// 共享测试辅助：网络边界一律 mock global.fetch（src/api.js 只依赖 fetch 与 localStorage）。
import { render } from '@testing-library/react'
import { createElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'

/** 构造 src/api.js 期望的 fetch 响应：ok/status/text()。 */
export function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => {
      if (body === undefined || body === null) return ''
      if (typeof body === 'string') return body
      return JSON.stringify(body)
    },
  }
}

/** 原样返回文本（非 JSON body 分支）。 */
export function textResponse(text, status = 200) {
  return response(text, status)
}

/**
 * 安装 fetch mock。handler(call) 返回 response(...)；返回 Error 实例表示网络层抛错。
 * call = { path, method, headers, body }，body 为解析后的请求体。
 */
export function installServer(handler) {
  const calls = []
  const fetchMock = vi.fn(async (path, options = {}) => {
    const call = {
      path,
      method: (options.method || 'GET').toUpperCase(),
      headers: options.headers || {},
      body: undefined,
    }
    if (options.body !== undefined) {
      try {
        call.body = JSON.parse(options.body)
      } catch {
        call.body = options.body
      }
    }
    calls.push(call)
    const result = handler(call)
    // 返回 Error 表示网络层抛错（模拟断连/超时），由 fetch mock 直接 reject
    if (result instanceof Error) throw result
    return result
  })
  vi.stubGlobal('fetch', fetchMock)
  return { calls, fetch: fetchMock }
}

/** 按 `${METHOD} ${path}` 精确查表的路由式 handler（未命中则抛错，便于定位）。 */
export function routes(table) {
  return (call) => {
    const key = `${call.method} ${call.path}`
    const entry = table[key]
    if (entry === undefined) throw new Error(`unexpected request: ${key}`)
    if (entry instanceof Error) throw entry
    return typeof entry === 'function' ? entry(call) : entry
  }
}

/** 带 MemoryRouter 渲染（Layout 使用 NavLink/useLocation）。 */
export function renderWithRouter(ui, { route = '/' } = {}) {
  return render(createElement(MemoryRouter, { initialEntries: [route] }, ui))
}

function base64Segment(value) {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** 写入一份可被 src/jwt.js 解出的 JWT（sub/role 决定页面权限）。 */
export function setJwt(payload) {
  localStorage.setItem('openan-debug-token', `${base64Segment({ alg: 'HS256' })}.${base64Segment(payload)}.sig`)
}

/** 常用管理员/普通用户身份。 */
export const ADMIN = { sub: 'admin', role: 'admin' }
export const OPERATOR = { sub: 'operator', role: 'user' }
