// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '../src/mock.js'

// mock.js 用一个 100ms 的 setTimeout 模拟网络延迟，这里统一用假时钟等待。
async function call(path, options) {
  const promise = mockApi(path, options)
  // 先挂一个空 catch：拒绝在推进假时钟时就已发生，避免 vitest 报 unhandled rejection。
  promise.catch(() => {})
  await vi.advanceTimersByTimeAsync(100)
  return promise
}

beforeEach(() => {
  vi.useFakeTimers()
})

describe('mockApi fixtures', () => {
  it('serves the login and identity fixtures', async () => {
    await expect(call('/debug/api/v1/auth/login', { method: 'POST' })).resolves.toEqual({
      token: 'mock-token',
      username: 'admin',
      role: 'admin',
    })
    await expect(call('/debug/api/v1/auth/me')).resolves.toEqual({ username: 'admin', role: 'admin' })
  })

  it('serves the seed list and answers creation with a new id', async () => {
    const seeds = await call('/debug/api/v1/seeds')

    expect(seeds).toHaveLength(1)
    expect(seeds[0].name).toBe('订阅事件样本（mock）')
    await expect(call('/debug/api/v1/seeds', { method: 'POST' })).resolves.toMatchObject({ id: 2 })
  })

  it('serves variants, history, users and console send fixtures', async () => {
    const variants = await call('/debug/api/v1/variants')
    expect(variants[0]).toMatchObject({ seedId: 1, enabled: true, seq: 0 })

    const history = await call('/debug/api/v1/history?feature=a2at&limit=100')
    expect(history.total).toBe(1)
    expect(history.items[0].taskState).toBe('TASK_STATE_COMPLETED')
    expect(history.items[0].createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)

    const users = await call('/debug/api/v1/users')
    expect(users).toEqual([{ id: 1, username: 'admin', role: 'admin', enabled: true }])

    const sent = await call('/debug/api/v1/console/send', { method: 'POST' })
    expect(sent.status).toBe(200)
    expect(sent.response.task.status.state).toBe('TASK_STATE_COMPLETED')
  })

  it('serves two mock agents, one service layer and one wireless network agent', async () => {
    const agents = await call('/debug/api/v1/agents')

    expect(agents.map((agent) => [agent.layer, agent.networkDomain])).toEqual([
      ['service', null],
      ['network', 'wireless'],
    ])
    expect(agents[0].isDefault).toBe(true)
  })

  it('serves the registry card samples', async () => {
    const samples = await call('/debug/api/v1/registry/samples')

    expect(samples.map((sample) => sample.key)).toEqual(['minimal-agent', 'mock-sample-agent'])
    expect(samples[0].card.skills[0].id).toBe('example-skill')
  })

  it('derives a created agent from the posted draft', async () => {
    const created = await call('/debug/api/v1/agents', {
      method: 'POST',
      body: JSON.stringify({ organization: 'OpenAN', name: 'RAN Agent', description: 'desc', layer: 'network', networkDomain: 'wireless' }),
    })

    expect(created).toEqual({
      id: 2,
      organization: 'OpenAN',
      name: 'RAN Agent',
      description: 'desc',
      enabled: true,
      layer: 'network',
      networkDomain: 'wireless',
      isDefault: false,
    })
  })

  it('drops the network domain for service-layer drafts', async () => {
    const created = await call('/debug/api/v1/agents', {
      method: 'POST',
      body: JSON.stringify({ layer: 'service', networkDomain: 'wireless' }),
    })

    expect(created.layer).toBe('service')
    expect(created.networkDomain).toBeNull()
  })

  it('falls back to defaults when the create body is not valid JSON', async () => {
    const created = await call('/debug/api/v1/agents', { method: 'POST', body: '{not json' })

    expect(created).toMatchObject({ organization: 'OpenAN', name: '新 Mock Agent', description: '', layer: 'service' })
  })

  it('serves and persists the service urls', async () => {
    const urls = await call('/debug/api/v1/settings/service-urls')
    expect(urls.registryUrl).toContain('/rc')
    await expect(call('/debug/api/v1/settings/service-urls', { method: 'PUT' })).resolves.toEqual(urls)
  })

  it('answers the four debug-proxy features with a generic proxy result', async () => {
    for (const feature of ['registry', 'orchestration', 'execution', 'ontology']) {
      await expect(call(`/debug/api/v1/debug-proxy/${feature}`, { method: 'POST' })).resolves.toEqual({
        status: 200,
        contentType: 'application/json',
        kind: 'json',
        body: { mock: true },
        latencyMs: 5,
      })
    }
  })

  it('accepts PATCH and DELETE on an agent id and rejects other verbs', async () => {
    await expect(call('/debug/api/v1/agents/3', { method: 'PATCH' })).resolves.toEqual({ ok: true })
    await expect(call('/debug/api/v1/agents/3', { method: 'DELETE' })).resolves.toEqual({ ok: true })
    await expect(call('/debug/api/v1/agents/3', { method: 'PUT' })).rejects.toThrow(
      'no mock for PUT /debug/api/v1/agents/3',
    )
  })

  it('strips the query string before fixture lookup', async () => {
    const seeds = await call('/debug/api/v1/seeds?feature=a2at')

    expect(seeds[0].id).toBe(1)
  })

  it('reports unknown routes', async () => {
    await expect(call('/debug/api/v1/unknown')).rejects.toThrow('no mock for GET /debug/api/v1/unknown')
  })
})
