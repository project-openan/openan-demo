// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

// PostmanConsole 的 Agent 卡片模式：注册/更新接口的「界面编辑 ↔ raw JSON」双通道、
// 样例加载、按组织+名称回填、注册失败后的改名/更新/注销重注册引导。
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import PostmanConsole from '../../src/components/PostmanConsole.jsx'
import { installServer, renderWithRouter, response } from '../helpers.js'

const TARGETS = {
  registryUrl: 'http://rc:5000',
  orchestrationUrl: 'http://oc:5001',
  executionHostUrl: 'http://a2a:9100',
  ontologyUrl: 'http://ot:8787',
}

const ENDPOINTS = [
  {
    key: 'register',
    label: '注册 Agent 卡片',
    method: 'POST',
    path: '/rest/v1/registry-center/agent-cards',
    bodyEditor: 'agentcard',
    note: '需携带 signatures',
  },
  {
    key: 'update',
    label: '更新 Agent 卡片',
    method: 'PUT',
    path: '/rest/v1/registry-center/agent-cards/OpenAN/Demo',
    bodyEditor: 'agentcard',
  },
]

const SAMPLE_CARD = {
  name: 'Sample Agent',
  description: '样例卡片',
  version: '1.0.0',
  provider: { organization: 'SampleOrg', url: 'https://example.com' },
  capabilities: { streaming: true, pushNotifications: false, extensions: [] },
  skills: [{ id: 's1', name: '样例技能', description: '说明', tags: ['demo'] }],
  supportedInterfaces: [{ url: 'http://127.0.0.1:8080/', protocolBinding: 'HTTP+JSON', protocolVersion: '1.0.0' }],
}

const PROXY_URL = '/debug/api/v1/debug-proxy/registry'
const HISTORY_URL = '/debug/api/v1/history?feature=registry&limit=100'

function cardServer(proxy, history = { items: [] }) {
  return installServer((call) => {
    if (call.path === '/debug/api/v1/settings/service-urls') return response(TARGETS)
    if (call.path === HISTORY_URL) return response(history)
    if (call.path === '/debug/api/v1/registry/samples') {
      return response([{ key: 'minimal-agent', label: '样例：极简 Agent', description: '', card: SAMPLE_CARD }])
    }
    if (call.path === PROXY_URL) return proxy(call)
    throw new Error(`unexpected request: ${call.method} ${call.path}`)
  })
}

async function renderCardConsole(proxy = () => response({ status: 200, kind: 'json', body: { ok: true } }), history) {
  const server = cardServer(proxy, history)
  const utils = renderWithRouter(
    <PostmanConsole
      feature="registry"
      title="注册中心调测"
      subtitle="卡片"
      targetKey="registryUrl"
      targetLabel="registry"
      endpoints={ENDPOINTS}
      enableAgentCard
    />,
  )
  await act(async () => {})
  return { ...utils, ...server }
}

const proxyCalls = (calls) => calls.filter((call) => call.path === PROXY_URL)
const openBodyTab = () => fireEvent.click(screen.getAllByText('Body')[0])
const nameInput = () => screen.getByPlaceholderText('例如 RAN Energy Saving Agent')
const orgInput = () => screen.getByPlaceholderText('例如 Huawei')
const descriptionInput = () => screen.getByPlaceholderText(/负责RAN能效优化/)
const rawTextarea = () => screen.getByPlaceholderText('{"agentCards": [...]}')

async function toFormMode() {
  openBodyTab()
  fireEvent.click(screen.getByRole('button', { name: '界面编辑' }))
  await act(async () => {})
}

async function toRawMode() {
  openBodyTab()
  fireEvent.click(screen.getByRole('button', { name: 'raw · JSON' }))
  await act(async () => {})
}

function fillValidCard() {
  fireEvent.change(nameInput(), { target: { value: 'RAN ES Agent' } })
  fireEvent.change(descriptionInput(), { target: { value: '负责 RAN 能效优化' } })
  fireEvent.change(orgInput(), { target: { value: 'Huawei' } })
  fireEvent.click(screen.getByText('添加技能'))
  fireEvent.change(screen.getByPlaceholderText('例如 ran-es-intent-exploration'), { target: { value: 'ran-es' } })
  fireEvent.change(screen.getByPlaceholderText('例如 RAN ES Intent Exploration'), { target: { value: '意图探索' } })
  fireEvent.change(screen.getByPlaceholderText(/评估并确定指定/), { target: { value: '评估目标' } })
  fireEvent.change(screen.getByPlaceholderText('例如 http://127.0.0.1:8080/'), { target: { value: 'http://127.0.0.1:9100/' } })
}

describe('PostmanConsole agent card mode', () => {
  it('loads the registry samples into the form toolbar', async () => {
    const { calls } = await renderCardConsole()
    await toFormMode()

    expect(calls.filter((call) => call.path === '/debug/api/v1/registry/samples')).toHaveLength(1)
    expect(screen.getByRole('option', { name: '样例：极简 Agent' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('组织，例如 MyOrg')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('名称，例如 My Agent')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '载入已有卡片' })).toBeInTheDocument()
    expect(screen.getByText('扩展 extensions')).toBeInTheDocument()
  })

  it('serialises the form card into the raw JSON body', async () => {
    await renderCardConsole()
    await toFormMode()

    fireEvent.change(nameInput(), { target: { value: 'RAN ES Agent' } })
    await toRawMode()

    const body = JSON.parse(rawTextarea().value)
    expect(body.agentCards).toHaveLength(1)
    expect(body.agentCards[0].name).toBe('RAN ES Agent')
    expect(body.agentCards[0].version).toBe('1.0.0')
  })

  it('parses an agentCards wrapper back into the form', async () => {
    await renderCardConsole()
    await toRawMode()

    fireEvent.change(rawTextarea(), {
      target: { value: JSON.stringify({ agentCards: [{ ...SAMPLE_CARD }] }) },
    })
    fireEvent.click(screen.getByRole('button', { name: '界面编辑' }))

    expect(nameInput()).toHaveValue('Sample Agent')
    expect(orgInput()).toHaveValue('SampleOrg')
    expect(screen.getByDisplayValue('样例技能')).toBeInTheDocument()
  })

  it('parses a bare card object back into the form', async () => {
    await renderCardConsole()
    await toRawMode()

    fireEvent.change(rawTextarea(), { target: { value: JSON.stringify(SAMPLE_CARD) } })
    fireEvent.click(screen.getByRole('button', { name: '界面编辑' }))

    expect(nameInput()).toHaveValue('Sample Agent')
  })

  it('refuses to switch to the form when the body is not valid JSON', async () => {
    await renderCardConsole()
    await toRawMode()

    fireEvent.change(rawTextarea(), { target: { value: '{broken' } })
    fireEvent.click(screen.getByRole('button', { name: '界面编辑' }))

    expect(await screen.findByText('JSON 解析失败，无法切换到界面编辑')).toBeInTheDocument()
    expect(rawTextarea()).toHaveValue('{broken')
  })

  it('starts from an empty card when the body is blank', async () => {
    await renderCardConsole()
    await toFormMode()

    expect(nameInput()).toHaveValue('')
    expect(screen.getByLabelText('streaming')).toBeChecked()
  })

  it('starts from an empty card when the body is a JSON array', async () => {
    await renderCardConsole()
    await toRawMode()

    fireEvent.change(rawTextarea(), { target: { value: '[1,2]' } })
    fireEvent.click(screen.getByRole('button', { name: '界面编辑' }))

    expect(nameInput()).toHaveValue('')
  })

  it('loads a sample card and resets it when the empty option is chosen', async () => {
    await renderCardConsole()
    await toFormMode()

    const sampleSelect = screen.getAllByRole('combobox')[1]
    fireEvent.change(sampleSelect, { target: { value: 'minimal-agent' } })
    expect(nameInput()).toHaveValue('Sample Agent')
    expect(screen.getByDisplayValue('样例技能')).toBeInTheDocument()

    fireEvent.change(sampleSelect, { target: { value: '' } })
    expect(nameInput()).toHaveValue('')
    expect(screen.queryByDisplayValue('样例技能')).toBeNull()
  })

  it('requires organisation and name before loading an existing card', async () => {
    const { calls } = await renderCardConsole()
    await toFormMode()

    fireEvent.click(screen.getByRole('button', { name: '载入已有卡片' }))

    expect(await screen.findByText('请输入组织与名称')).toBeInTheDocument()
    expect(proxyCalls(calls)).toHaveLength(0)
  })

  it('loads an existing card by organisation and name', async () => {
    const { calls } = await renderCardConsole((call) => {
      if (call.body.method === 'GET') {
        return response({ status: 200, kind: 'json', body: { agentCards: [SAMPLE_CARD] } })
      }
      return response({ status: 200, kind: 'json', body: { ok: true } })
    })
    await toFormMode()

    fireEvent.change(screen.getByPlaceholderText('组织，例如 MyOrg'), { target: { value: 'OpenAN' } })
    fireEvent.change(screen.getByPlaceholderText('名称，例如 My Agent'), { target: { value: 'Demo Agent' } })
    fireEvent.click(screen.getByRole('button', { name: '载入已有卡片' }))

    await waitFor(() => expect(nameInput()).toHaveValue('Sample Agent'))
    expect(proxyCalls(calls)[0].body).toEqual({
      method: 'GET',
      path: '/rest/v1/registry-center/agent-cards/OpenAN/Demo%20Agent',
    })
  })

  it('reports a failing card lookup with the http status', async () => {
    await renderCardConsole(() => response({ status: 404, kind: 'json', body: { detail: 'not found' } }))
    await toFormMode()

    fireEvent.change(screen.getByPlaceholderText('组织，例如 MyOrg'), { target: { value: 'OpenAN' } })
    fireEvent.change(screen.getByPlaceholderText('名称，例如 My Agent'), { target: { value: 'Demo Agent' } })
    fireEvent.click(screen.getByRole('button', { name: '载入已有卡片' }))

    expect(await screen.findByText('加载失败：HTTP 404')).toBeInTheDocument()
  })

  it('reports a card lookup that returns no agentCards', async () => {
    await renderCardConsole(() => response({ status: 200, kind: 'json', body: {} }))
    await toFormMode()

    fireEvent.change(screen.getByPlaceholderText('组织，例如 MyOrg'), { target: { value: 'OpenAN' } })
    fireEvent.change(screen.getByPlaceholderText('名称，例如 My Agent'), { target: { value: 'Demo' } })
    fireEvent.click(screen.getByRole('button', { name: '载入已有卡片' }))

    expect(await screen.findByText('未找到该卡片')).toBeInTheDocument()
  })

  it('reports a transport error during card lookup', async () => {
    await renderCardConsole(() => new Error('socket hang up'))
    await toFormMode()

    fireEvent.change(screen.getByPlaceholderText('组织，例如 MyOrg'), { target: { value: 'OpenAN' } })
    fireEvent.change(screen.getByPlaceholderText('名称，例如 My Agent'), { target: { value: 'Demo' } })
    fireEvent.click(screen.getByRole('button', { name: '载入已有卡片' }))

    expect(await screen.findByText('socket hang up')).toBeInTheDocument()
  })

  it('blocks sending an incomplete card and lists every validation error', async () => {
    const { calls } = await renderCardConsole()
    await toFormMode()

    fireEvent.click(screen.getByRole('button', { name: '发送' }))

    const error = await screen.findByText(/name 必填/)
    expect(error).toHaveTextContent('description 必填')
    expect(error).toHaveTextContent('provider.organization 必填')
    expect(error).toHaveTextContent('至少需要一个技能 (skills)')
    expect(proxyCalls(calls)).toHaveLength(0)
  })

  it('sends the form card wrapped in agentCards', async () => {
    const { calls } = await renderCardConsole()
    await toFormMode()

    fillValidCard()
    fireEvent.click(screen.getByRole('button', { name: '发送' }))

    await waitFor(() => expect(proxyCalls(calls)).toHaveLength(1))
    const payload = proxyCalls(calls)[0].body
    expect(payload.method).toBe('POST')
    expect(payload.path).toBe('/rest/v1/registry-center/agent-cards')
    expect(payload.body.agentCards[0]).toMatchObject({
      name: 'RAN ES Agent',
      provider: { organization: 'Huawei' },
      skills: [{ id: 'ran-es', name: '意图探索', description: '评估目标', tags: [] }],
      supportedInterfaces: [{ url: 'http://127.0.0.1:9100/', protocolBinding: 'HTTP+JSON', protocolVersion: '1.0.0' }],
    })
    expect(payload.body.agentCards[0].skills[0]).not.toHaveProperty('tags', ['demo'])
  })

  it('sends the raw JSON body while in json mode', async () => {
    const { calls } = await renderCardConsole()
    await toRawMode()

    fireEvent.change(rawTextarea(), { target: { value: JSON.stringify({ agentCards: [SAMPLE_CARD] }) } })
    fireEvent.click(screen.getByRole('button', { name: '发送' }))

    await waitFor(() => expect(proxyCalls(calls)).toHaveLength(1))
    expect(proxyCalls(calls)[0].body.body.agentCards[0].name).toBe('Sample Agent')
  })

  it('offers the rename/update shortcut when the registry reports a duplicate card', async () => {
    await renderCardConsole(() => response({
      status: 409,
      kind: 'json',
      body: { detail: 'duplicate agent (Demo Agent, OpenAN)' },
    }))
    await toFormMode()

    fillValidCard()
    fireEvent.click(screen.getByRole('button', { name: '发送' }))

    const hint = await screen.findByText(/注册中心已存在同名卡片/)
    expect(hint).toHaveTextContent('OpenAN / Demo Agent')

    fireEvent.click(screen.getByRole('button', { name: '改为更新（PUT）' }))

    expect(screen.getAllByRole('combobox')[0]).toHaveValue('PUT')
    expect(screen.getByPlaceholderText('/rest/v1/...')).toHaveValue(
      '/rest/v1/registry-center/agent-cards/OpenAN/Demo%20Agent',
    )
    expect(screen.queryByText(/注册中心已存在同名卡片/)).toBeNull()
  })

  it('reads the duplicate detail from the errors.error[0].errorMessage field', async () => {
    await renderCardConsole(() => response({
      status: 409,
      kind: 'json',
      body: { errors: { error: [{ errorMessage: 'duplicate agent (Demo Agent, OpenAN)' }] } },
    }))
    await toFormMode()

    fillValidCard()
    fireEvent.click(screen.getByRole('button', { name: '发送' }))

    expect(await screen.findByText(/注册中心已存在同名卡片/)).toBeInTheDocument()
  })

  it('ignores the duplicate hint', async () => {
    await renderCardConsole(() => response({ status: 409, kind: 'json', body: { detail: 'duplicate agent (A, B)' } }))
    await toFormMode()

    fillValidCard()
    fireEvent.click(screen.getByRole('button', { name: '发送' }))
    await screen.findByText(/注册中心已存在同名卡片/)

    fireEvent.click(screen.getByRole('button', { name: '忽略' }))
    expect(screen.queryByText(/注册中心已存在同名卡片/)).toBeNull()
  })

  it('does not offer the hint for other conflicts', async () => {
    await renderCardConsole(() => response({ status: 409, kind: 'json', body: { detail: 'write conflict' } }))
    await toFormMode()

    fillValidCard()
    fireEvent.click(screen.getByRole('button', { name: '发送' }))

    await screen.findByText('409 Conflict')
    expect(screen.queryByText(/注册中心已存在同名卡片/)).toBeNull()
  })

  it('deletes the duplicate card and re-registers it', async () => {
    let attempt = 0
    const { calls } = await renderCardConsole(() => {
      attempt += 1
      if (attempt === 1) return response({ status: 409, kind: 'json', body: { detail: 'duplicate agent (Demo Agent, OpenAN)' } })
      return response({ status: 200, kind: 'json', body: { ok: true } })
    })
    await toFormMode()

    fillValidCard()
    fireEvent.click(screen.getByRole('button', { name: '发送' }))
    await screen.findByText(/注册中心已存在同名卡片/)

    fireEvent.click(screen.getByRole('button', { name: '注销并重新注册' }))

    await waitFor(() => expect(proxyCalls(calls)).toHaveLength(3))
    expect(proxyCalls(calls)[1].body).toEqual({
      method: 'DELETE',
      path: '/rest/v1/registry-center/agent-cards/OpenAN/Demo%20Agent',
    })
    expect(await screen.findByText('200 OK')).toBeInTheDocument()
  })

  it('reports a failing delete during the re-register flow', async () => {
    let attempt = 0
    await renderCardConsole(() => {
      attempt += 1
      if (attempt === 1) return response({ status: 409, kind: 'json', body: { detail: 'duplicate agent (Demo Agent, OpenAN)' } })
      return response({ detail: 'delete forbidden' }, 403)
    })
    await toFormMode()

    fillValidCard()
    fireEvent.click(screen.getByRole('button', { name: '发送' }))
    await screen.findByText(/注册中心已存在同名卡片/)

    fireEvent.click(screen.getByRole('button', { name: '注销并重新注册' }))

    expect(await screen.findByText('delete forbidden')).toBeInTheDocument()
  })

  it('restores a card from history in form mode', async () => {
    await renderCardConsole(undefined, {
      items: [
        {
          id: 21,
          requestBody: {
            method: 'POST',
            path: '/rest/v1/registry-center/agent-cards',
            body: { agentCards: [SAMPLE_CARD] },
          },
          responseBody: { status: 200 },
          latencyMs: 3,
          createdAt: '2026-01-02T03:04:05.000Z',
        },
      ],
    })

    fireEvent.click(screen.getByRole('button', { name: /历史/ }))
    fireEvent.click(await screen.findByText('/rest/v1/registry-center/agent-cards'))

    expect(screen.getByText(/正在查看历史记录 #21/)).toBeInTheDocument()
    await toFormMode()
    expect(nameInput()).toHaveValue('Sample Agent')
  })

  it('restores an empty card when the history body has no agentCards', async () => {
    await renderCardConsole(undefined, {
      items: [
        {
          id: 22,
          requestBody: { method: 'POST', path: '/rest/v1/registry-center/agent-cards', body: { note: 'no cards' } },
          responseBody: { status: 200 },
          latencyMs: 1,
          createdAt: '2026-01-02T03:04:06.000Z',
        },
      ],
    })

    fireEvent.click(screen.getByRole('button', { name: /历史/ }))
    fireEvent.click(await screen.findByText('/rest/v1/registry-center/agent-cards'))
    await toFormMode()

    expect(nameInput()).toHaveValue('')
  })

  it('offers no duplicate hint for a non-json proxy result', async () => {
    await renderCardConsole(() => response({ status: 200, kind: 'text', body: 'duplicate agent (Demo Agent, OpenAN)' }))
    await toFormMode()

    fillValidCard()
    fireEvent.click(screen.getByRole('button', { name: '发送' }))

    expect(await screen.findByText('200 OK')).toBeInTheDocument()
    expect(screen.queryByText(/注册中心已存在同名卡片/)).toBeNull()
  })

  it('previews the raw card body with syntax highlighting', async () => {
    await renderCardConsole()
    await toRawMode()

    fireEvent.change(rawTextarea(), { target: { value: JSON.stringify({ agentCards: [SAMPLE_CARD] }) } })
    fireEvent.click(screen.getByText('高亮预览'))

    expect(document.querySelector('.pm-json-preview')).toHaveTextContent('"agentCards"')
    expect(screen.queryByPlaceholderText('{"agentCards": [...]}')).toBeNull()
  })

  it('shows the card note of the register endpoint', async () => {
    await renderCardConsole()

    expect(screen.getByText(/需携带 signatures/)).toBeInTheDocument()

    fireEvent.click(screen.getAllByText('更新 Agent 卡片')[0])
    await act(async () => {})
    expect(screen.queryByText(/需携带 signatures/)).toBeNull()
  })

  it('keeps the samples request to a single call when the endpoint changes', async () => {
    const { calls } = await renderCardConsole()

    fireEvent.click(screen.getAllByText('更新 Agent 卡片')[0])
    await act(async () => {})
    fireEvent.click(screen.getAllByText('注册 Agent 卡片')[0])
    await act(async () => {})

    expect(calls.filter((call) => call.path === '/debug/api/v1/registry/samples')).toHaveLength(1)
  })
})
