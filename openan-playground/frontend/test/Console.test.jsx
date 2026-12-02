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

// 保护的行为：A2A 调测台（Console）的模板端点/示例报文生成、被测智能体切换、
// console/send 适配、历史记录（含 Mock Agent 入站记录）回放，以及数据集请求生成器注入。
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import i18n from '../src/i18n/index.js'
import ConsolePage from '../src/pages/Console.jsx'
import { EXTENSION_URIS, PLACEHOLDER_PROMPT, TEMPLATE_URIS } from '../src/templates.js'
import { installFetchRoutes, jsonResponse } from './helpers/http.js'

const DEFAULT_TEMPLATE = TEMPLATE_URIS[0]
const OTHER_TEMPLATE = TEMPLATE_URIS[2]

const INSTANCES = [
  { id: 'inst-1', name: 'Mock A', port: 9001, healthy: true },
  { id: 'inst-2', name: 'Mock B', port: 9002, healthy: false },
]

const TRACE_EXAMPLES = [
  {
    templateUri: DEFAULT_TEMPLATE,
    promptText: 'rendered prompt for default',
    partsText: 'task parts default',
  },
]

const ASSOCIATIONS = [
  {
    instanceId: 'inst-1',
    agentRowId: 3,
    scoped: true,
    templates: [{ templateUri: OTHER_TEMPLATE, seed: 1, expanded: 1 }],
    pairCounts: { seed: 1, expanded: 1 },
  },
]

const PICKER_PAIR = {
  pairId: 'pair-1',
  protocol: 'Notification-T',
  templateUri: OTHER_TEMPLATE,
  scenario: 'incident subscription',
  requestPrompt: 'prompt from dataset',
  partsText: 'parts from dataset',
}

function routes(extra = []) {
  return [
    ...extra,
    { method: 'GET', match: '/api/v1/console/datasets/agent-associations', reply: jsonResponse({ associations: ASSOCIATIONS }) },
    { method: 'GET', match: '/console/datasets/expanded/pairs', reply: jsonResponse({ total: 1, pageSize: 12, templateUris: [OTHER_TEMPLATE], items: [PICKER_PAIR] }) },
    { method: 'GET', match: '/console/trace-prompts', reply: jsonResponse({ examples: TRACE_EXAMPLES }) },
    { method: 'GET', match: '/api/v1/mock-instances', reply: jsonResponse({ instances: INSTANCES }) },
    { method: 'GET', match: '/api/v1/settings/service-urls', reply: jsonResponse({ mockAgent: 'http://mock-agent:8080' }) },
    { method: 'GET', match: '/api/v1/history', reply: jsonResponse({ items: [] }) },
    {
      method: 'POST',
      match: '/api/v1/console/send',
      reply: jsonResponse({ status: 200, latencyMs: 9, response: { task: { id: 'mock', status: { state: 'TASK_STATE_COMPLETED' } } } }),
    },
  ]
}

function renderPage() {
  return render(
    <MemoryRouter>
      <ConsolePage />
    </MemoryRouter>,
  )
}

function pathInput(container) {
  return container.querySelector('.pm-path-input')
}

function bodyText(container) {
  return container.querySelector('.pm-json-area').value
}

function targetSelect(container) {
  return container.querySelector('.agent-trigger')
}

async function mountPage(httpRoutes = routes()) {
  const http = installFetchRoutes(httpRoutes)
  const view = renderPage()
  await waitFor(() => expect(http.find('GET', '/console/trace-prompts')).toHaveLength(1))
  return { http, ...view }
}

function clickEndpoint(container, label) {
  const item = [...container.querySelectorAll('.pm-endpoint')].find((node) => node.textContent.includes(label))
  fireEvent.click(item)
}

async function selectInstance(container, id, expectedLabel) {
  await waitFor(() => expect([...targetSelect(container).options].some((option) => option.value === id)).toBe(true))
  fireEvent.change(targetSelect(container), { target: { value: id } })
  await waitFor(() => expect(container.textContent).toContain(expectedLabel))
}

describe('页面框架与模板端点', () => {
  it('渲染标题、内置目标与被测智能体下拉', async () => {
    const { container } = await mountPage()

    expect(screen.getAllByText(i18n.t('console.title')).length).toBeGreaterThan(0)
    expect(screen.getAllByText(i18n.t('console.subtitle')).length).toBeGreaterThan(0)
    expect(screen.getByText(i18n.t('console.targetUnderTest'))).toBeInTheDocument()
    expect(targetSelect(container).textContent).toContain(i18n.t('console.target.builtinWithPath'))
    await waitFor(() => expect(targetSelect(container).textContent).toContain('Mock A'))
    // 有实采示例时给出提示
    expect(screen.getByText(i18n.t('console.hint.realTrafficOrDataset'))).toBeInTheDocument()
  })

  it('默认选中 send 端点并用默认模板生成示例报文', async () => {
    const { container } = await mountPage()

    expect(screen.getByText(i18n.t('console.endpoint.send'))).toBeInTheDocument()
    expect(container.querySelector('.pm-method-select')).toHaveValue('POST')
    expect(pathInput(container)).toHaveValue('/message:send')

    // 初始 body 为空，点击端点后按 buildExample 生成示例报文
    clickEndpoint(container, i18n.t('console.endpoint.send'))
    fireEvent.click(document.querySelectorAll('.pm-req-tabs .pm-req-tab')[2])
    const body = JSON.parse(bodyText(container))
    expect(body.message.metadata.templateUri).toBe(DEFAULT_TEMPLATE)
    expect(body.message.parts[0].text).toBe('task parts default')
    expect(body.message.metadata[EXTENSION_URIS['Task-T']]).toBe('rendered prompt for default')
  })

  it('切换模板端点后示例报文改用该模板，缺少实采数据时用占位 prompt', async () => {
    const { container } = await mountPage()

    fireEvent.click(screen.getAllByText(otherTemplateLabel())[0])
    fireEvent.click(document.querySelectorAll('.pm-req-tabs .pm-req-tab')[2])

    const body = JSON.parse(bodyText(container))
    expect(body.message.metadata.templateUri).toBe(OTHER_TEMPLATE)
    expect(body.message.metadata[EXTENSION_URIS['Notification-T']]).toBe(PLACEHOLDER_PROMPT)
    expect(container.textContent).toContain(i18n.t('console.endpoint.templateNote'))
  })

  it('切换被测智能体后目标标签展示实例名与健康状态', async () => {
    const { container } = await mountPage()

    fireEvent.change(targetSelect(container), { target: { value: 'inst-1' } })
    await waitFor(() => expect(container.textContent).toContain('Mock A · :9001'))

    fireEvent.change(targetSelect(container), { target: { value: 'inst-2' } })
    await waitFor(() =>
      expect(container.textContent).toContain(`Mock B · :9002${i18n.t('console.state.notRunning')}`),
    )
  })

  it('实例加载失败时给出错误且无实采示例时不显示提示', async () => {
    const { container } = await mountPage(
      routes([
        { method: 'GET', match: '/api/v1/mock-instances', reply: jsonResponse({ detail: 'instances down' }, 500) },
        { method: 'GET', match: '/console/trace-prompts', reply: jsonResponse({ examples: [] }) },
      ]),
    )

    await waitFor(() => expect(container.textContent).toContain('instances down'))
    expect(screen.queryByText(i18n.t('console.hint.realTrafficOrDataset'))).not.toBeInTheDocument()
  })
})

describe('发送请求', () => {
  it('经 console/send 适配器发送：note 取模板 URI，选中实例时带 instanceId', async () => {
    const { http, container } = await mountPage()

    clickEndpoint(container, i18n.t('console.endpoint.send'))
    await selectInstance(container, 'inst-1', 'Mock A · :9001')
    fireEvent.click(document.querySelector('.pm-send'))

    await waitFor(() => expect(http.find('POST', '/api/v1/console/send')).toHaveLength(1))
    const sent = http.find('POST', '/api/v1/console/send')[0].body
    expect(sent.instanceId).toBe('inst-1')
    expect(sent.note).toBe(DEFAULT_TEMPLATE)
    expect(sent.request.message.metadata.templateUri).toBe(DEFAULT_TEMPLATE)

    await waitFor(() => expect(container.textContent).toContain('TASK_STATE_COMPLETED'))
  })

  it('未选实例时 note 回落为请求路径且不带 instanceId', async () => {
    const { http, container } = await mountPage()

    clickEndpoint(container, i18n.t('console.endpoint.send'))
    fireEvent.click(document.querySelectorAll('.pm-req-tabs .pm-req-tab')[2])
    fireEvent.change(container.querySelector('.pm-json-area'), { target: { value: '' } })
    fireEvent.click(document.querySelector('.pm-send'))

    await waitFor(() => expect(http.find('POST', '/api/v1/console/send')).toHaveLength(1))
    const sent = http.find('POST', '/api/v1/console/send')[0].body
    expect(sent.instanceId).toBeUndefined()
    expect(sent.note).toBe('/message:send')
    expect(container.querySelector('.pm-resp-status').textContent).toContain('200 OK')
  })
})

describe('历史记录回放', () => {
  it('console/send 记录按 request 还原报文与端点', async () => {
    const { container } = await mountPage(
      routes([
        {
          method: 'GET',
          match: '/api/v1/history',
          reply: jsonResponse({
            items: [
              {
                id: 5,
                latencyMs: 8,
                createdAt: '2026-12-02T08:00:00.000Z',
                requestBody: { note: 'sent for test', request: { message: { metadata: { templateUri: OTHER_TEMPLATE } } } },
                responseBody: { response: { status: 200, kind: 'json', body: { ok: true } } },
              },
            ],
          }),
        },
      ]),
    )

    fireEvent.click(document.querySelectorAll('.pm-tab-btn')[1])
    await waitFor(() => expect(screen.getByText('sent for test')).toBeInTheDocument())
    fireEvent.click(document.querySelector('.pm-hist-item'))

    fireEvent.click(document.querySelectorAll('.pm-req-tabs .pm-req-tab')[2])
    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.edit') }))
    expect(bodyText(container)).toContain(OTHER_TEMPLATE)
    expect(container.querySelector('.pm-path-input')).toHaveValue('/message:send')
  })

  it('Mock Agent 入站记录重建标准报文并把扩展 URI 写进 metadata', async () => {
    const { container } = await mountPage(
      routes([
        {
          method: 'GET',
          match: '/api/v1/history',
          reply: jsonResponse({
            items: [
              {
                id: 6,
                latencyMs: 11,
                requestBody: {
                  templateUri: OTHER_TEMPLATE,
                  promptText: 'inbound prompt',
                  negotiationContext: { round: 1 },
                  requestedExtensions: [EXTENSION_URIS['Notification-T']],
                },
                responseBody: { state: 'TASK_STATE_COMPLETED' },
              },
              {
                id: 7,
                requestBody: { templateUri: DEFAULT_TEMPLATE, promptText: 'second inbound' },
                responseBody: {},
              },
            ],
          }),
        },
      ]),
    )

    fireEvent.click(document.querySelectorAll('.pm-tab-btn')[1])
    await waitFor(() => expect(document.querySelectorAll('.pm-hist-item')).toHaveLength(2))

    fireEvent.click(document.querySelectorAll('.pm-hist-item')[0])
    fireEvent.click(document.querySelectorAll('.pm-req-tabs .pm-req-tab')[2])
    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.edit') }))
    const body = JSON.parse(bodyText(container))
    expect(body.message.metadata.templateUri).toBe(OTHER_TEMPLATE)
    expect(body.message.metadata[EXTENSION_URIS['Notification-T']]).toBe('inbound prompt')
    expect(body.message.metadata.negotiationContext).toEqual({ round: 1 })
    expect(body.message.parts[0].text).toBe(OTHER_TEMPLATE)

    fireEvent.click(document.querySelectorAll('.pm-hist-item')[1])
    fireEvent.click(document.querySelectorAll('.pm-req-tabs .pm-req-tab')[2])
    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.edit') }))
    const second = JSON.parse(bodyText(container))
    // requestedExtensions 缺失时按模板族回落扩展 URI
    expect(second.message.metadata[EXTENSION_URIS['Task-T']]).toBe('second inbound')
  })

  it('入站记录既无模板 URI 也无扩展时 metadata 为空，任务文本用兜底串', async () => {
    const { container } = await mountPage(
      routes([
        {
          method: 'GET',
          match: '/api/v1/history',
          reply: jsonResponse({
            items: [{ id: 8, requestBody: { promptText: 'no template' } }],
          }),
        },
      ]),
    )

    fireEvent.click(document.querySelectorAll('.pm-tab-btn')[1])
    await waitFor(() => expect(document.querySelectorAll('.pm-hist-item')).toHaveLength(1))
    fireEvent.click(document.querySelector('.pm-hist-item'))
    fireEvent.click(document.querySelectorAll('.pm-req-tabs .pm-req-tab')[2])
    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.edit') }))

    const body = JSON.parse(bodyText(container))
    expect(body.message.metadata).toEqual({})
    expect(body.message.parts[0].text).toBe('inbound replay')
  })
})

describe('数据集请求生成器', () => {
  it('选中带关联的智能体后按范围打开选择器，选中请求对注入报文', async () => {
    const { http, container } = await mountPage()

    await selectInstance(container, 'inst-1', 'Mock A · :9001')

    fireEvent.click(screen.getByRole('button', { name: i18n.t('console.dataset.button') }))

    await waitFor(() => expect(http.find('GET', '/console/datasets/expanded/pairs')).toHaveLength(1))
    const url = http.find('GET', '/console/datasets/expanded/pairs')[0].url
    expect(url).toContain('agentId=3')
    expect(screen.getByText(i18n.t('picker.titleWithAgent', { id: 3 }))).toBeInTheDocument()
    // 关联范围决定模板下拉选项
    expect(screen.getByRole('option', { name: OTHER_TEMPLATE })).toBeInTheDocument()

    await waitFor(() => expect(container.textContent).toContain('incident subscription'))
    fireEvent.click(screen.getByRole('button', { name: new RegExp(i18n.t('picker.pick')) }))

    await waitFor(() => expect(document.querySelector('.pm-json-area').value).toContain(OTHER_TEMPLATE))
    const injected = JSON.parse(document.querySelector('.pm-json-area').value)
    expect(injected.message.parts[0].text).toBe('parts from dataset')
    expect(injected.message.metadata[EXTENSION_URIS['Notification-T']]).toBe('prompt from dataset')
    // 选择器关闭
    expect(screen.queryByText(i18n.t('picker.titleWithAgent', { id: 3 }))).not.toBeInTheDocument()
  })

  it('请求对缺 partsText 时用场景名生成任务文本，未知协议不写扩展字段', async () => {
    const { container } = await mountPage(
      routes([
        {
          method: 'GET',
          match: '/console/datasets/expanded/pairs',
          reply: jsonResponse({
            total: 1,
            pageSize: 12,
            templateUris: [OTHER_TEMPLATE],
            items: [{ ...PICKER_PAIR, protocol: 'Unknown-T', partsText: '', requestPrompt: 'ignored prompt' }],
          }),
        },
      ]),
    )

    fireEvent.click(screen.getByRole('button', { name: i18n.t('console.dataset.button') }))
    await waitFor(() => expect(container.textContent).toContain('incident subscription'))
    fireEvent.click(screen.getByRole('button', { name: new RegExp(i18n.t('picker.pick')) }))
    fireEvent.click(document.querySelectorAll('.pm-req-tabs .pm-req-tab')[2])

    const injected = JSON.parse(document.querySelector('.pm-json-area').value)
    expect(injected.message.parts[0].text).toBe(
      i18n.t('console.dataset.taskPrompt', { name: 'incident subscription' }),
    )
    expect(Object.keys(injected.message.metadata)).toEqual(['templateUri'])
  })

  it('关闭选择器不注入报文', async () => {
    const { container } = await mountPage()

    fireEvent.click(screen.getByRole('button', { name: i18n.t('console.dataset.button') }))
    await screen.findByText(i18n.t('picker.title'))
    fireEvent.click(screen.getByRole('button', { name: '✕' }))

    expect(screen.queryByText(i18n.t('picker.title'))).not.toBeInTheDocument()
  })
})

function otherTemplateLabel() {
  const parts = OTHER_TEMPLATE.split('/')
  return `${parts[0]} · ${parts[2]}`
}
