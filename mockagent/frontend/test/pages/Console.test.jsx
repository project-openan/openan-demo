// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ConsolePage from '../../src/pages/Console.jsx'
import { ADMIN, installServer, renderWithRouter, response, setJwt } from '../helpers.js'

const TARGETS = {
  registryUrl: 'http://rc:5000',
  orchestrationUrl: 'http://oc:5001',
  executionHostUrl: 'http://a2a:9100',
  ontologyUrl: 'http://ot:8787',
}

const TEMPLATE_URI = 'Task-T/network-layer/private-line-complaint/v1'
const TEMPLATE_LABEL = 'Task-T · private-line-complaint'
const EXTENSION_URI = 'https://projects.tmforum.org/a2aproject/telecommunication/extensions/Task-T/v1'

const INSTANCES = [
  { id: 'inst-1', name: '无线打桩实例', port: 9100, healthy: true },
  { id: 'inst-2', name: '未运行的实例', port: 9101, healthy: false },
]

const ASSOCIATIONS = [
  {
    instanceId: 'inst-1',
    agentRowId: 7,
    name: '无线打桩实例',
    port: 9100,
    scoped: true,
    templates: [{ templateUri: TEMPLATE_URI }],
    pairCounts: { seed: 2, expanded: 3 },
  },
]

const PAIR = {
  pairId: 'expanded-1',
  protocol: 'Task-T',
  templateUri: TEMPLATE_URI,
  scenario: '专线投诉',
  requestPrompt: '工单 INC-001',
  requestPromptPreview: '工单 INC-001…',
  responseText: '已定位',
}

function consolePageServer(overrides = {}) {
  return installServer((call) => {
    const key = `${call.method} ${call.path.split('?')[0]}`
    if (overrides[key]) return overrides[key](call)
    if (key === 'GET /debug/api/v1/mock-instances') return response({ instances: INSTANCES })
    if (key === 'GET /debug/api/v1/console/trace-prompts') return response({ examples: [] })
    if (key === 'GET /debug/api/v1/console/datasets/agent-associations') return response({ associations: ASSOCIATIONS })
    if (key === 'GET /debug/api/v1/settings/service-urls') return response(TARGETS)
    if (key === 'GET /debug/api/v1/history') return response({ items: [] })
    if (key === 'POST /debug/api/v1/console/send') return response({ status: 200, latencyMs: 5, response: { ok: true } })
    if (key === 'GET /debug/api/v1/console/datasets/expanded/pairs') {
      return response({ total: 1, pageSize: 12, templateUris: [TEMPLATE_URI], items: [PAIR] })
    }
    throw new Error(`unexpected request: ${key}`)
  })
}

async function renderConsolePage(options = {}) {
  setJwt(ADMIN)
  const server = consolePageServer(options.overrides)
  const utils = renderWithRouter(<ConsolePage />, { route: '/' })
  await waitFor(() => expect(screen.getAllByRole('option', { name: /无线打桩实例/ }).length).toBeGreaterThanOrEqual(1))
  return { ...utils, ...server }
}

// 顶栏的被测智能体选择器在文档流里排在 PostmanConsole 的方法选择器之前
const targetSelect = () => screen.getAllByRole('combobox')[0]
const bodyTextarea = () => screen.getByPlaceholderText(/^请求 body/)
const openBodyTab = () => fireEvent.click(screen.getAllByText('Body')[0])

async function chooseTemplateEndpoint() {
  fireEvent.click(screen.getAllByText(TEMPLATE_LABEL)[0])
  await act(async () => {})
  // 请求体只在 Body 页签下渲染
  fireEvent.click(screen.getAllByText('Body')[0])
}

function bodyModel() {
  return JSON.parse(bodyTextarea().value)
}

describe('ConsolePage (A2A-T SDK 调测)', () => {
  it('renders the console with the default embedded mock agent as target', async () => {
    await renderConsolePage()

    expect(screen.getAllByText('A2A-T SDK 调测').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('内嵌 Mock Agent（默认 · /debug/a2a）')).toBeInTheDocument()
    expect(screen.getByTitle('内嵌 Mock Agent（默认）')).toBeInTheDocument()
    expect(screen.getByText('A2A 接口')).toBeInTheDocument()
    expect(screen.getByText('A2A 消息发送（message:send）')).toBeInTheDocument()
    expect(screen.getByText('Task-T 模板示例')).toBeInTheDocument()
  })

  it('describes the selected instance in the target chip', async () => {
    await renderConsolePage()

    fireEvent.change(targetSelect(), { target: { value: 'inst-1' } })
    expect(screen.getByTitle('无线打桩实例 · :9100')).toBeInTheDocument()

    fireEvent.change(targetSelect(), { target: { value: 'inst-2' } })
    expect(screen.getByTitle('未运行的实例 · :9101（未运行）')).toBeInTheDocument()
  })

  it('reports a failure of the instance list', async () => {
    setJwt(ADMIN)
    installServer((call) => {
      if (call.path === '/debug/api/v1/mock-instances') return response({ detail: 'instance list down' }, 500)
      if (call.path === '/debug/api/v1/console/trace-prompts') return response({ examples: [] })
      if (call.path === '/debug/api/v1/console/datasets/agent-associations') return response({ associations: [] })
      if (call.path === '/debug/api/v1/settings/service-urls') return response(TARGETS)
      if (call.path.startsWith('/debug/api/v1/history')) return response({ items: [] })
      throw new Error(`unexpected request: ${call.path}`)
    })
    renderWithRouter(<ConsolePage />, { route: '/' })

    expect(await screen.findByText('instance list down')).toBeInTheDocument()
  })

  it('fills the template example for the chosen template', async () => {
    await renderConsolePage()
    await chooseTemplateEndpoint()

    const body = bodyModel()
    expect(body.message.metadata.templateUri).toBe(TEMPLATE_URI)
    expect(body.message.parts).toEqual([{ text: 'debug request' }])
    expect(body.message.metadata[EXTENSION_URI]).toBe('<在此粘贴 A2A-T 渲染后的 prompt 文本>')
  })

  it('uses the captured trace prompt for the template example', async () => {
    await renderConsolePage({
      overrides: {
        'GET /debug/api/v1/console/trace-prompts': () => response({
          examples: [{ templateUri: TEMPLATE_URI, promptText: '实采 prompt', partsText: '实采 parts' }],
        }),
      },
    })

    expect(screen.getByText(/模板示例自动使用实采报文/)).toBeInTheDocument()
    await chooseTemplateEndpoint()

    const body = bodyModel()
    expect(body.message.metadata[EXTENSION_URI]).toBe('实采 prompt')
    expect(body.message.parts).toEqual([{ text: '实采 parts' }])
  })

  it('sends the rendered request through the console adapter', async () => {
    const { calls } = await renderConsolePage()
    await chooseTemplateEndpoint()

    fireEvent.click(screen.getByRole('button', { name: '发送' }))

    await waitFor(() => expect(calls.some((call) => call.path === '/debug/api/v1/console/send')).toBe(true))
    const send = calls.find((call) => call.path === '/debug/api/v1/console/send')
    expect(send.body.note).toBe(TEMPLATE_URI)
    expect(send.body.request.message.metadata.templateUri).toBe(TEMPLATE_URI)
    expect(send.body.instanceId).toBeUndefined()

    expect(await screen.findByText('200 OK')).toBeInTheDocument()
  })

  it('binds the selected instance to the outgoing request', async () => {
    const { calls } = await renderConsolePage()
    await chooseTemplateEndpoint()
    fireEvent.change(targetSelect(), { target: { value: 'inst-1' } })

    fireEvent.click(screen.getByRole('button', { name: '发送' }))

    await waitFor(() => expect(calls.some((call) => call.path === '/debug/api/v1/console/send')).toBe(true))
    expect(calls.find((call) => call.path === '/debug/api/v1/console/send').body.instanceId).toBe('inst-1')
  })

  it('generates a request body from a dataset pair of the selected agent', async () => {
    await renderConsolePage()
    fireEvent.change(targetSelect(), { target: { value: 'inst-1' } })

    fireEvent.click(screen.getByRole('button', { name: '数据集请求…' }))

    expect(await screen.findByText(/从数据集生成请求（Agent#7 关联范围）/)).toBeInTheDocument()
    fireEvent.click(await screen.findByText('选用 →'))

    await waitFor(() => expect(screen.getByPlaceholderText(/^请求 body/)).toBeInTheDocument())
    const body = JSON.parse(screen.getByPlaceholderText(/^请求 body/).value)
    expect(body.message.metadata.templateUri).toBe(TEMPLATE_URI)
    expect(body.message.metadata[EXTENSION_URI]).toBe('工单 INC-001')
    expect(body.message.parts).toEqual([{ text: '执行专线投诉任务', metadata: {} }])
  })

  it('restores a console/send history record through extractRequest', async () => {
    await renderConsolePage({
      overrides: {
        'GET /debug/api/v1/history': () => response({
          items: [
            {
              id: 11,
              templateUri: TEMPLATE_URI,
              requestBody: { note: TEMPLATE_URI, request: { message: { messageId: 'm-11', metadata: { templateUri: TEMPLATE_URI } } } },
              responseBody: { status: 200 },
              latencyMs: 8,
              createdAt: '2026-01-02T03:04:05.000Z',
            },
          ],
        }),
      },
    })

    fireEvent.click(screen.getByRole('button', { name: /历史/ }))
    fireEvent.click(await screen.findByText(TEMPLATE_URI))

    expect(screen.getByText(/正在查看历史记录 #11/)).toBeInTheDocument()
    expect(screen.getAllByRole('combobox')[1]).toHaveValue('POST')
    expect(screen.getByPlaceholderText('/rest/v1/...')).toHaveValue('/message:send')

    openBodyTab()
    expect(document.querySelector('.pm-json-preview')).toHaveTextContent('"messageId": "m-11"')
  })

  it('rebuilds an inbound mock-agent record for replay', async () => {
    await renderConsolePage({
      overrides: {
        'GET /debug/api/v1/history': () => response({
          items: [
            {
              id: 12,
              templateUri: TEMPLATE_URI,
              requestBody: { templateUri: TEMPLATE_URI, promptText: '入站 prompt' },
              responseBody: { state: 'TASK_STATE_COMPLETED' },
              latencyMs: 4,
              createdAt: '2026-01-02T03:04:06.000Z',
            },
          ],
        }),
      },
    })

    fireEvent.click(screen.getByRole('button', { name: /历史/ }))
    fireEvent.click(await screen.findByText(`入站 · ${TEMPLATE_URI}`))
    openBodyTab()

    const preview = document.querySelector('.pm-json-preview')
    expect(preview).toHaveTextContent('"templateUri": "Task-T/network-layer/private-line-complaint/v1"')
    expect(preview).toHaveTextContent(EXTENSION_URI)
    // parts.text 回落到 templateUri（入站记录没有 note 时）
    expect(preview).toHaveTextContent('"text": "Task-T/network-layer/private-line-complaint/v1"')
  })

  it('rebuilds an inbound record of an unmapped template family without an extension key', async () => {
    await renderConsolePage({
      overrides: {
        'GET /debug/api/v1/history': () => response({
          items: [
            {
              id: 14,
              requestBody: { templateUri: 'Unknown-T/network-layer/x/v1', promptText: '未知模板族 prompt' },
              responseBody: {},
              latencyMs: 1,
              createdAt: '2026-01-02T03:04:08.000Z',
            },
          ],
        }),
      },
    })

    fireEvent.click(screen.getByRole('button', { name: /历史/ }))
    fireEvent.click(await screen.findByText('入站 · Unknown-T/network-layer/x/v1'))
    openBodyTab()

    const preview = document.querySelector('.pm-json-preview')
    expect(preview).toHaveTextContent('"templateUri": "Unknown-T/network-layer/x/v1"')
    expect(preview).not.toHaveTextContent('https://projects.tmforum.org')
  })

  it('keeps the negotiation context when replaying a negotiation record', async () => {
    const negotiationUri = 'Negotiation-T/target-negotiation/propose/v1'
    await renderConsolePage({
      overrides: {
        'GET /debug/api/v1/history': () => response({
          items: [
            {
              id: 13,
              requestBody: {
                templateUri: negotiationUri,
                promptText: '协商请求',
                requestedExtensions: ['https://ext/negotiation'],
                negotiationContext: { negotiationId: 'neg-1' },
              },
              responseBody: {},
              latencyMs: 2,
              createdAt: '2026-01-02T03:04:07.000Z',
            },
          ],
        }),
      },
    })

    fireEvent.click(screen.getByRole('button', { name: /历史/ }))
    fireEvent.click(await screen.findByText(`入站 · ${negotiationUri}`))
    openBodyTab()

    const preview = document.querySelector('.pm-json-preview')
    expect(preview).toHaveTextContent('https://ext/negotiation')
    expect(preview).toHaveTextContent('"negotiationId": "neg-1"')
  })
})
