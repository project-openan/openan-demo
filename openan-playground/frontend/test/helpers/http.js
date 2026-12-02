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

// 网络替身工具：用「方法 + URL 片段」路由表模拟后端，并记录真实请求，
// 让测试既能断言 UI 行为，又能断言发出的请求体（网络边界唯一 mock 点）。
import { vi } from 'vitest'

export function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  }
}

export function textResponse(text, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
  }
}

function matches(matcher, url) {
  if (typeof matcher === 'function') return matcher(url)
  if (matcher instanceof RegExp) return matcher.test(url)
  return url.includes(matcher)
}

function toError(reply) {
  return reply instanceof Error
}

/**
 * 装配 fetch 路由。
 * routes: [{ method?: 'GET'|'POST'|..., match: string|RegExp|fn, reply: response|fn|Error }]
 * reply 为函数时收到 { url, method, options, body }（body 已按 JSON 解析，解析失败为 undefined）。
 * 未匹配的请求返回 404，避免静默落到 mock 数据源。
 */
export function installFetchRoutes(routes) {
  const calls = []
  const fetchMock = vi.fn(async (url, options = {}) => {
    const method = (options.method || 'GET').toUpperCase()
    let body
    if (typeof options.body === 'string') {
      try {
        body = JSON.parse(options.body)
      } catch {
        body = undefined
      }
    } else {
      body = options.body
    }
    calls.push({ url, method, options, body })
    const route = routes.find((item) => (!item.method || item.method === method) && matches(item.match, url))
    if (!route) return jsonResponse({ detail: `no route for ${method} ${url}` }, 404)
    const reply = typeof route.reply === 'function' ? route.reply({ url, method, options, body }) : route.reply
    if (toError(reply)) throw reply
    return reply
  })
  vi.stubGlobal('fetch', fetchMock)
  const find = (method, fragment) => calls.filter((call) => call.method === method && call.url.includes(fragment))
  return {
    fetchMock,
    calls,
    routes,
    find,
    last: (method, fragment) => find(method, fragment).at(-1),
    urls: () => calls.map((call) => `${call.method} ${call.url}`),
  }
}
