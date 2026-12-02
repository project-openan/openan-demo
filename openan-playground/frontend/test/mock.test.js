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

// 保护的行为：内置 mock 数据源在无后端时的路由匹配、查询串剥离、请求体回显，
// 以及未知路由必须显式报错（避免静默返回假数据）。
import { describe, expect, it, vi, afterEach } from 'vitest'
import { mockApi } from '../src/mock.js'

async function callMock(path, options) {
  const pending = mockApi(path, options)
  // 假定时器推进期间先挂上兜底处理，避免失败用例出现 unhandled rejection 噪音。
  pending.catch(() => {})
  await vi.runAllTimersAsync()
  return pending
}

describe('mockApi', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('按「方法 + 路径」命中 fixture，忽略查询串', async () => {
    vi.useFakeTimers()

    await expect(callMock('/debug/api/v1/seeds?x=1')).resolves.toHaveLength(1)
    await expect(callMock('/debug/api/v1/agents')).resolves.toHaveLength(2)
    await expect(callMock('/debug/api/v1/settings/service-urls')).resolves.toMatchObject({
      registryUrl: expect.stringContaining('9004'),
    })
  })

  it('POST agents 回显提交的分层与域名，缺省值有默认文案', async () => {
    vi.useFakeTimers()

    const created = await callMock('/debug/api/v1/agents', {
      method: 'POST',
      body: JSON.stringify({ organization: 'Acme', name: 'Agent A', layer: 'network', networkDomain: 'optical' }),
    })

    expect(created).toMatchObject({ organization: 'Acme', name: 'Agent A', layer: 'network', networkDomain: 'optical', isDefault: false })

    const fallback = await callMock('/debug/api/v1/agents', { method: 'POST', body: '{bad json' })
    expect(fallback.organization).toBe('OpenAN')
    expect(fallback.description).toBe('')
    expect(fallback.networkDomain).toBeNull()
  })

  it('服务层 Agent 的网络域一律置空', async () => {
    vi.useFakeTimers()

    const created = await callMock('/debug/api/v1/agents', {
      method: 'POST',
      body: JSON.stringify({ layer: 'service', networkDomain: 'wireless' }),
    })

    expect(created.networkDomain).toBeNull()
  })

  it('单个 Agent 的 PATCH/DELETE 返回 ok', async () => {
    vi.useFakeTimers()

    await expect(callMock('/debug/api/v1/agents/7', { method: 'PATCH', body: '{}' })).resolves.toEqual({ ok: true })
    await expect(callMock('/debug/api/v1/agents/7', { method: 'DELETE' })).resolves.toEqual({ ok: true })
  })

  it('未知路由抛错而不是返回空数据', async () => {
    vi.useFakeTimers()

    await expect(callMock('/debug/api/v1/unknown')).rejects.toThrow('no mock for GET /debug/api/v1/unknown')
  })

  it('GET 单个 Agent 不在 mock 覆盖范围内（仅 PATCH/DELETE）', async () => {
    vi.useFakeTimers()

    await expect(callMock('/debug/api/v1/agents/7', { method: 'GET' })).rejects.toThrow('no mock for GET /debug/api/v1/agents/7')
  })
})

describe('内置 mock 的其余离线能力', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('登录/当前用户/用户列表/种子/变体/历史都有可用的演示数据', async () => {
    vi.useFakeTimers()

    await expect(callMock('/debug/api/v1/auth/login', { method: 'POST', body: '{}' })).resolves.toMatchObject({
      token: 'mock-token',
      role: 'admin',
    })
    await expect(callMock('/debug/api/v1/auth/me')).resolves.toEqual({ username: 'admin', role: 'admin' })
    await expect(callMock('/debug/api/v1/seeds', { method: 'POST', body: '{}' })).resolves.toMatchObject({ id: 2 })
    await expect(callMock('/debug/api/v1/variants')).resolves.toHaveLength(1)
    await expect(callMock('/debug/api/v1/users')).resolves.toHaveLength(1)

    const history = await callMock('/debug/api/v1/history?feature=a2at&limit=100')
    expect(history.items).toHaveLength(1)
    expect(history.items[0].latencyMs).toBe(12)

    const sent = await callMock('/debug/api/v1/console/send', { method: 'POST', body: '{}' })
    expect(sent.response.task.status.state).toBe('TASK_STATE_COMPLETED')
  })

  it('注册中心样例外卡与调试代理都返回可渲染结构', async () => {
    vi.useFakeTimers()

    const samples = await callMock('/debug/api/v1/registry/samples')
    expect(samples.map((sample) => sample.key)).toEqual(['minimal-agent', 'mock-sample-agent'])
    expect(samples[0].card.provider.organization).toBe('MyOrg')

    for (const feature of ['registry', 'orchestration', 'execution', 'ontology']) {
      await expect(callMock(`/debug/api/v1/debug-proxy/${feature}`, { method: 'POST', body: '{}' })).resolves.toMatchObject({
        status: 200,
        kind: 'json',
        body: { mock: true },
      })
    }
  })
})
