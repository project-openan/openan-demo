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

// 保护的行为：token 存取、请求头装配、响应解析、HTTP 错误映射、
// 401 会话失效处理，以及后端不可达时回落到内置 mock 数据源。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api, apiFetch, getToken, setToken } from '../src/api.js'
import { installFetchRoutes, jsonResponse, textResponse } from './helpers/http.js'

// 预热动态 import：apiFetch 的回落分支用 import('./mock')，先加载好模块，
// 避免在 vi.useFakeTimers() 下等模块解析（模块图加载依赖定时器）。
await import('../src/mock.js')

function stubLocation() {
  const location = { href: '/' }
  Object.defineProperty(window, 'location', { configurable: true, writable: true, value: location })
  return location
}

describe('token 存取', () => {
  it('未登录时返回空串，写入后可读、清空后移除', () => {
    expect(getToken()).toBe('')

    setToken('jwt-token')
    expect(getToken()).toBe('jwt-token')
    expect(localStorage.getItem('openan-debug-token')).toBe('jwt-token')

    setToken('')
    expect(getToken()).toBe('')
    expect(localStorage.getItem('openan-debug-token')).toBeNull()
  })
})

describe('apiFetch 请求装配', () => {
  it('GET 默认带 JSON Content-Type，未登录不带 Authorization', async () => {
    const http = installFetchRoutes([{ method: 'GET', match: '/api/v1/ping', reply: jsonResponse({ ok: true }) }])

    await expect(api.get('/debug/api/v1/ping')).resolves.toEqual({ ok: true })

    const call = http.last('GET', '/api/v1/ping')
    expect(call.url).toBe('/api/v1/ping')
    expect(call.options.headers).toEqual({ 'Content-Type': 'application/json' })
  })

  it('已登录时带 Bearer token，且 call 方自定义头不被覆盖', async () => {
    setToken('abc.def')
    const http = installFetchRoutes([
      { method: 'GET', match: '/api/v1/ping', reply: jsonResponse({}) },
    ])

    await apiFetch('/debug/api/v1/ping', { headers: { 'X-Trace': '1' } })

    const call = http.last('GET', '/api/v1/ping')
    expect(call.options.headers).toEqual({
      'Content-Type': 'application/json',
      'X-Trace': '1',
      Authorization: 'Bearer abc.def',
    })
  })

  it('非 /debug 前缀的路径原样发出', async () => {
    const http = installFetchRoutes([{ match: '/health', reply: jsonResponse({}) }])

    await api.get('/health')

    expect(http.calls[0].url).toBe('/health')
  })

  it('JSON 响应解析为对象，空响应体解析为 null', async () => {
    installFetchRoutes([
      { method: 'GET', match: '/api/v1/object', reply: jsonResponse({ a: 1 }) },
      { method: 'GET', match: '/api/v1/empty', reply: jsonResponse(undefined, 204) },
    ])

    await expect(api.get('/debug/api/v1/object')).resolves.toEqual({ a: 1 })
    await expect(api.get('/debug/api/v1/empty')).resolves.toBeNull()
  })

  it('非 JSON 响应体按原始文本返回', async () => {
    installFetchRoutes([{ method: 'GET', match: '/api/v1/plain', reply: textResponse('hello') }])

    await expect(api.get('/debug/api/v1/plain')).resolves.toBe('hello')
  })
})

describe('HTTP 错误到 ApiError 的映射', () => {
  it('detail 为字符串时直接作为错误信息', async () => {
    installFetchRoutes([
      { method: 'GET', match: '/api/v1/boom', reply: jsonResponse({ detail: 'card not found' }, 404) },
    ])

    await expect(api.get('/debug/api/v1/boom')).rejects.toMatchObject({
      name: 'Error',
      status: 404,
      message: 'card not found',
    })
  })

  it('detail 为对象时序列化，缺失 detail 时回落到 HTTP 状态文本', async () => {
    installFetchRoutes([
      { method: 'GET', match: '/api/v1/object-detail', reply: jsonResponse({ detail: { field: 'name' } }, 422) },
      { method: 'GET', match: '/api/v1/no-detail', reply: jsonResponse({}, 500) },
    ])

    await expect(api.get('/debug/api/v1/object-detail')).rejects.toThrow('{"field":"name"}')
    await expect(api.get('/debug/api/v1/no-detail')).rejects.toThrow('HTTP 500')
  })

  it('ApiError 携带状态码，且不会被回落逻辑吞掉', async () => {
    const http = installFetchRoutes([
      { method: 'POST', match: '/api/v1/boom', reply: jsonResponse({ detail: 'bad' }, 400) },
    ])

    const error = await api.post('/debug/api/v1/boom', { x: 1 }).catch((err) => err)

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(400)
    expect(http.calls).toHaveLength(1)
  })

  it('401 时清除本地 token 并跳转到部署基路径', async () => {
    setToken('stale-token')
    const location = stubLocation()
    installFetchRoutes([
      { method: 'GET', match: '/api/v1/me', reply: jsonResponse({ detail: 'expired' }, 401) },
    ])

    await expect(api.get('/debug/api/v1/me')).rejects.toThrow('expired')

    expect(getToken()).toBe('')
    expect(location.href).toBe(import.meta.env.BASE_URL)
  })

  it('401 但本地无 token 时不跳转（登录失败的普通 401）', async () => {
    const location = stubLocation()
    installFetchRoutes([
      { method: 'POST', match: '/api/v1/auth/login', reply: jsonResponse({ detail: 'bad password' }, 401) },
    ])

    await expect(api.post('/debug/api/v1/auth/login', { username: 'u', password: 'p' })).rejects.toThrow('bad password')

    expect(location.href).toBe('/')
  })
})

describe('后端不可达时的内置 mock 回落', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('网络错误回落到本地 fixture（按原始 /debug 路径匹配）', async () => {
    vi.useFakeTimers()
    installFetchRoutes([
      { method: 'GET', match: '/api/v1/settings/service-urls', reply: new TypeError('fetch failed') },
    ])

    const result = api.get('/debug/api/v1/settings/service-urls')
    await vi.runAllTimersAsync()
    const urls = await result

    expect(urls.registryUrl).toContain('9004')
  })

  it('mock 数据源没有该路由时把错误抛给调用方', async () => {
    vi.useFakeTimers()
    installFetchRoutes([
      { method: 'GET', match: '/api/v1/not-in-fixtures', reply: new TypeError('fetch failed') },
    ])

    const result = api.get('/debug/api/v1/not-in-fixtures').catch((err) => err.message)
    await vi.advanceTimersByTimeAsync(150)

    await expect(result).resolves.toBe('no mock for GET /debug/api/v1/not-in-fixtures')
  })
})

describe('api 便捷方法', () => {
  it('post/put/patch 以 JSON 发送请求体，del 使用 DELETE', async () => {
    const http = installFetchRoutes([
      { method: 'POST', match: '/api/v1/thing', reply: jsonResponse({ ok: true }) },
      { method: 'PUT', match: '/api/v1/thing', reply: jsonResponse({ ok: true }) },
      { method: 'PATCH', match: '/api/v1/thing', reply: jsonResponse({ ok: true }) },
      { method: 'DELETE', match: '/api/v1/thing/1', reply: jsonResponse({ ok: true }) },
    ])

    await api.post('/debug/api/v1/thing', { a: 1 })
    await api.put('/debug/api/v1/thing', { b: 2 })
    await api.patch('/debug/api/v1/thing', { c: 3 })
    await api.del('/debug/api/v1/thing/1')

    expect(http.last('POST', '/api/v1/thing').body).toEqual({ a: 1 })
    expect(http.last('PUT', '/api/v1/thing').body).toEqual({ b: 2 })
    expect(http.last('PATCH', '/api/v1/thing').body).toEqual({ c: 3 })
    expect(http.last('DELETE', '/api/v1/thing/1').options.body).toBeUndefined()
  })

  it('getText 把非字符串响应转成文本，空响应得到空串', async () => {
    installFetchRoutes([
      { method: 'GET', match: '/api/v1/log', reply: textResponse('line 1\nline 2') },
      { method: 'GET', match: '/api/v1/obj', reply: jsonResponse({ a: 1 }) },
      { method: 'GET', match: '/api/v1/nothing', reply: jsonResponse(undefined, 200) },
    ])

    await expect(api.getText('/debug/api/v1/log')).resolves.toBe('line 1\nline 2')
    await expect(api.getText('/debug/api/v1/obj')).resolves.toBe('[object Object]')
    await expect(api.getText('/debug/api/v1/nothing')).resolves.toBe('')
  })
})

beforeEach(() => {
  localStorage.clear()
})
