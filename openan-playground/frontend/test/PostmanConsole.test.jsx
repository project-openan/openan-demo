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

// 保护的行为：调测台的请求构建（方法/路径/查询参数/请求头/请求体）、
// 响应展示（状态/耗时/大小/类型/原始报文）、历史记录回放、复制、
// AgentCard 表单模式（样例/加载已有卡片/校验/duplicate-agent 处置）与错误态。
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../src/i18n/index.js'
import PostmanConsole from '../src/components/PostmanConsole.jsx'
import { emptyAgentCard } from '../src/components/AgentCardForm.jsx'
import { installFetchRoutes, jsonResponse } from './helpers/http.js'

const CARD = {
  name: 'Demo Agent',
  version: '1.0.0',
  description: 'demo',
  provider: { organization: 'OpenAN', url: 'https://example.com' },
  capabilities: { streaming: true, pushNotifications: false, extensions: [] },
  skills: [{ id: 's1', name: 'Skill', description: 'does things', tags: ['demo'] }],
  supportedInterfaces: [{ url: 'http://127.0.0.1:8080/', protocolBinding: 'HTTP+JSON', protocolVersion: '1.0.0' }],
  defaultInputModes: ['text/plain'],
  defaultOutputModes: ['application/json'],
}

const ENDPOINTS = [
  { key: 'list', label: 'List cards', method: 'GET', path: '/rest/v1/cards?includeStatus=true', exampleBody: null },
  {
    key: 'create',
    label: 'Create card',
    method: 'POST',
    path: '/rest/v1/cards',
    exampleBody: { a: 1 },
    defaultHeaders: { 'A2A-Version': '1.0' },
  },
  {
    key: 'card',
    label: 'Register card',
    method: 'POST',
    path: '/rest/v1/cards/register',
    bodyEditor: 'agentcard',
    exampleBody: { agentCards: [CARD] },
  },
  { key: 'update', label: 'Update card', method: 'PUT', path: '/rest/v1/cards/OpenAN/Demo-Agent', bodyEditor: 'agentcard' },
  { key: 'remove', label: 'Remove card', method: 'DELETE', path: '/rest/v1/cards/1', exampleBody: null, note: 'danger zone' },
]

const FOLDERS = [
  { key: 'cards', label: 'Cards', items: ['list', 'create', 'card', 'update', 'remove'] },
]

function routeDefaults(extra = []) {
  return [
    ...extra,
    { method: 'GET', match: '/api/v1/settings/service-urls', reply: jsonResponse({ registryUrl: 'http://registry:9004' }) },
    { method: 'GET', match: '/api/v1/history', reply: jsonResponse({ items: [] }) },
  ]
}

function consoleElement(props = {}) {
  return (
    <PostmanConsole
      feature="registry"
      title="Registry console"
      subtitle="registry subtitle"
      targetKey="registryUrl"
      targetLabel="registry"
      endpoints={ENDPOINTS}
      folders={FOLDERS}
      {...props}
    />
  )
}

function renderConsole(props = {}) {
  return render(consoleElement(props))
}

function pathInput(container) {
  return container.querySelector('.pm-path-input')
}

function methodSelect(container) {
  return container.querySelector('.pm-method-select')
}

function reqTab(name) {
  return [...document.querySelectorAll('.pm-req-tabs .pm-req-tab')].find((button) =>
    button.textContent.startsWith(name),
  )
}

function sendButton() {
  return document.querySelector('.pm-send')
}

function responseStatus(container) {
  return container.querySelector('.pm-resp-status')
}

function dataRows(container) {
  return [...container.querySelectorAll('.pm-kv-row')].filter((row) => !row.classList.contains('pm-kv-title'))
}

beforeEach(() => {
  localStorage.clear()
})

describe('基础渲染与目标服务', () => {
  it('挂载后加载服务地址、展示标题与目标', async () => {
    installFetchRoutes(routeDefaults())
    renderConsole()

    expect(screen.getByText('Registry console')).toBeInTheDocument()
    expect(screen.getByText('registry subtitle')).toBeInTheDocument()
    expect(screen.getByText(i18n.t('common.loading'))).toBeInTheDocument()

    expect(await screen.findByText('http://registry:9004')).toBeInTheDocument()
    expect(screen.getAllByText('{{registry}}').length).toBeGreaterThan(0)
  })

  it('服务地址加载失败时目标显示未知，取消勾选目录不会崩', async () => {
    installFetchRoutes([
      { method: 'GET', match: '/api/v1/settings/service-urls', reply: jsonResponse({ detail: 'nope' }, 500) },
      { method: 'GET', match: '/api/v1/history', reply: jsonResponse({ items: [] }) },
    ])
    renderConsole()

    expect(await screen.findByText(i18n.t('postman.unknown'))).toBeInTheDocument()
  })

  it('targetOverride / topbarExtra / footer 优先展示', async () => {
    installFetchRoutes(routeDefaults())
    renderConsole({
      targetOverride: 'custom target label',
      topbarExtra: <span>extra slot</span>,
      footer: <div>footer slot</div>,
    })

    await screen.findByText('custom target label')
    expect(screen.getByText('extra slot')).toBeInTheDocument()
    expect(screen.getByText('footer slot')).toBeInTheDocument()
    expect(screen.queryByText('http://registry:9004')).not.toBeInTheDocument()
  })

  it('未提供 folders 时回落到单一集合分组', async () => {
    installFetchRoutes(routeDefaults())
    const { container } = renderConsole({ folders: [] })

    await screen.findByText('http://registry:9004')
    expect(container.querySelector('.pm-folder-count').textContent).toBe(String(ENDPOINTS.length))
    expect(screen.getByText(String(ENDPOINTS.length))).toBeInTheDocument()
  })

  it('端点备注渲染在 URL 行下方', async () => {
    installFetchRoutes(routeDefaults())
    const { container } = renderConsole()

    await screen.findByText('http://registry:9004')
    fireEvent.click(screen.getByText('Remove card'))

    expect(container.querySelector('.pm-note').textContent).toContain('danger zone')
  })
})

describe('集合侧栏与端点切换', () => {
  it('点击端点后同步方法、路径、示例报文与默认请求头', async () => {
    installFetchRoutes(routeDefaults())
    const { container } = renderConsole()
    await screen.findByText('http://registry:9004')

    fireEvent.click(screen.getByText('Create card'))

    expect(methodSelect(container)).toHaveValue('POST')
    expect(pathInput(container)).toHaveValue('/rest/v1/cards')
    fireEvent.click(reqTab('Body'))
    expect(container.querySelector('.pm-json-area').value).toBe('{\n  "a": 1\n}')

    fireEvent.click(reqTab('Headers'))
    const headerRow = dataRows(container)[0]
    expect(headerRow.querySelectorAll('input')[1]).toHaveValue('A2A-Version')
    expect(headerRow.querySelectorAll('input')[2]).toHaveValue('1.0')
  })

  it('文件夹标题可折叠，折叠时隐藏端点，再次点击展开', async () => {
    installFetchRoutes(routeDefaults())
    const { container } = renderConsole()
    await screen.findByText('http://registry:9004')

    fireEvent.click(screen.getByText('Cards'))
    expect(screen.queryByText('List cards')).not.toBeInTheDocument()
    expect(container.querySelector('.pm-caret')).not.toHaveClass('open')

    fireEvent.click(screen.getByText('Cards'))
    expect(screen.getByText('List cards')).toBeInTheDocument()
  })

  it('新建请求把表单恢复为当前端点的初始值', async () => {
    installFetchRoutes(routeDefaults())
    const { container } = renderConsole()
    await screen.findByText('http://registry:9004')

    fireEvent.change(pathInput(container), { target: { value: '/changed' } })
    expect(pathInput(container)).toHaveValue('/changed')

    fireEvent.click(screen.getByRole('button', { name: new RegExp(i18n.t('postman.newRequest')) }))
    expect(pathInput(container)).toHaveValue('/rest/v1/cards?includeStatus=true')
  })

  it('带查询串的端点切换后参数表解析出键值行', async () => {
    installFetchRoutes(routeDefaults())
    const { container } = renderConsole()
    await screen.findByText('http://registry:9004')

    fireEvent.click(screen.getByText('List cards'))

    const rows = dataRows(container)
    expect(rows[0].querySelectorAll('input')[1]).toHaveValue('includeStatus')
    expect(rows[0].querySelectorAll('input')[2]).toHaveValue('true')
  })
})

describe('Params / Headers 编辑', () => {
  it('编辑参数实时重建 URL，计数徽标与清除勾选同步', async () => {
    installFetchRoutes(routeDefaults())
    const { container } = renderConsole()
    await screen.findByText('http://registry:9004')

    const addParam = screen.getByRole('button', { name: `+ ${i18n.t('postman.add')}` })
    fireEvent.click(addParam)

    const row = dataRows(container)[0]
    const [enabled, key, value] = row.querySelectorAll('input')
    fireEvent.change(key, { target: { value: 'foo bar' } })
    fireEvent.change(value, { target: { value: 'a&b' } })

    expect(pathInput(container)).toHaveValue('/rest/v1/cards?foo%20bar=a%26b')
    expect(reqTab('Params').textContent).toContain('1')

    fireEvent.click(enabled)
    expect(pathInput(container)).toHaveValue('/rest/v1/cards')
    expect(reqTab('Params').textContent).not.toContain('1')
  })

  it('在最后一行输入时自动补一条空行，删除行后 URL 同步收敛', async () => {
    installFetchRoutes(routeDefaults())
    const { container } = renderConsole()
    await screen.findByText('http://registry:9004')

    fireEvent.click(screen.getByRole('button', { name: `+ ${i18n.t('postman.add')}` }))
    expect(dataRows(container)).toHaveLength(1)

    const lastRowKey = dataRows(container)[0].querySelectorAll('input')[1]
    fireEvent.change(lastRowKey, { target: { value: 'x' } })
    expect(dataRows(container)).toHaveLength(2)

    const deleteButton = dataRows(container)[0].querySelector('.kv-del')
    fireEvent.click(deleteButton)
    expect(dataRows(container)).toHaveLength(1)
    expect(pathInput(container)).toHaveValue('/rest/v1/cards')
  })

  it('请求头支持增删改并统计启用条数', async () => {
    installFetchRoutes(routeDefaults())
    const { container } = renderConsole()
    await screen.findByText('http://registry:9004')

    fireEvent.click(reqTab('Headers'))
    expect(container.querySelector('.pm-hint-line').textContent).toBe(i18n.t('postman.headerHint'))

    fireEvent.click(screen.getByRole('button', { name: `+ ${i18n.t('postman.add')}` }))
    const row = dataRows(container)[0]
    const inputs = row.querySelectorAll('input')
    fireEvent.change(inputs[1], { target: { value: 'X-Trace' } })
    fireEvent.change(inputs[2], { target: { value: 'trace-1' } })

    expect(reqTab('Headers').textContent).toContain('1')

    fireEvent.click(row.querySelector('.kv-del'))
    expect(dataRows(container)).toHaveLength(1)
  })
})

describe('请求 body 编辑器', () => {
  it('GET/DELETE 端点提示无请求体', async () => {
    installFetchRoutes(routeDefaults())
    const { container } = renderConsole()
    await screen.findByText('http://registry:9004')

    fireEvent.click(reqTab('Body'))
    expect(container.querySelector('.pm-req-body').textContent).toContain(i18n.t('postman.noBody', { method: 'GET' }))

    fireEvent.click(screen.getByText('Remove card'))
    fireEvent.click(reqTab('Body'))
    expect(container.querySelector('.pm-req-body').textContent).toContain(i18n.t('postman.noBody', { method: 'DELETE' }))
  })

  it('JSON 预览与编辑模式可切换', async () => {
    installFetchRoutes(routeDefaults())
    const { container } = renderConsole()
    await screen.findByText('http://registry:9004')

    fireEvent.click(screen.getByText('Create card'))
    fireEvent.click(reqTab('Body'))

    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.highlightPreview') }))
    expect(container.querySelector('.pm-json-preview').textContent).toContain('"a": 1')

    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.edit') }))
    expect(container.querySelector('.pm-json-area')).toBeInTheDocument()
  })

  it('无示例报文时占位文案不同', async () => {
    installFetchRoutes(routeDefaults())
    const { container } = renderConsole({
      endpoints: [{ key: 'bare', label: 'Bare', method: 'POST', path: '/bare', exampleBody: null }],
      folders: [{ key: 'single', label: 'Single', items: ['bare'] }],
    })
    await screen.findByText('http://registry:9004')
    fireEvent.click(reqTab('Body'))

    expect(container.querySelector('.pm-json-area').placeholder).toBe(i18n.t('postman.bodyPlaceholderOptional'))
  })
})

describe('发送请求与响应展示', () => {
  it('sendAdapter 收到完整载荷，响应状态/耗时/大小/类型/内容类型正确展示', async () => {
    installFetchRoutes(routeDefaults())
    const sendAdapter = vi.fn(async () => ({
      status: 201,
      kind: 'text',
      body: 'x'.repeat(2048),
      latencyMs: 7,
      contentType: 'text/plain; charset=utf-8',
    }))
    const { container } = renderConsole({ sendAdapter })
    await screen.findByText('http://registry:9004')

    fireEvent.click(screen.getByText('Create card'))
    fireEvent.click(sendButton())

    await waitFor(() => expect(responseStatus(container).textContent).toContain('201 Created'))
    expect(sendAdapter).toHaveBeenCalledWith({
      method: 'POST',
      path: '/rest/v1/cards',
      headers: { 'A2A-Version': '1.0' },
      body: { a: 1 },
    })
    expect(responseStatus(container).textContent).toContain('Created')
    expect(screen.getByText('7 ms')).toBeInTheDocument()
    expect(screen.getByText('2.0 KB')).toBeInTheDocument()
    expect(screen.getByText('text')).toBeInTheDocument()
    expect(screen.getByText('text/plain')).toBeInTheDocument()
    expect(container.querySelector('.pm-resp-status')).toHaveClass('ok')
    expect(container.querySelectorAll('pre.pm-code')[0].textContent).toHaveLength(2048)
  })

  it('请求头按启用项写入载荷，超过 1MB 的响应显示 MB', async () => {
    installFetchRoutes(routeDefaults())
    const sendAdapter = vi.fn(async () => ({
      status: 200,
      kind: 'text',
      body: 'y'.repeat(1024 * 1024 + 512 * 1024),
      latencyMs: 1,
    }))
    const { container } = renderConsole({ sendAdapter })
    await screen.findByText('http://registry:9004')

    fireEvent.click(screen.getByText('Create card'))
    fireEvent.click(reqTab('Headers'))
    const headerRow = dataRows(container)[1]
    const headerInputs = headerRow.querySelectorAll('input')
    fireEvent.change(headerInputs[1], { target: { value: 'X-Extra' } })
    fireEvent.change(headerInputs[2], { target: { value: '1' } })

    fireEvent.click(sendButton())

    await waitFor(() => expect(sendAdapter).toHaveBeenCalled())
    expect(sendAdapter.mock.calls[0][0].headers).toEqual({ 'A2A-Version': '1.0', 'X-Extra': '1' })
    expect(await screen.findByText('1.50 MB')).toBeInTheDocument()
  })

  it('未提供 sendAdapter 时经 debug-proxy 发出请求', async () => {
    const http = installFetchRoutes(
      routeDefaults([
        { method: 'POST', match: '/api/v1/debug-proxy/registry', reply: jsonResponse({ status: 200, kind: 'json', body: { ok: true } }) },
      ]),
    )
    const { container } = renderConsole()
    await screen.findByText('http://registry:9004')

    fireEvent.click(screen.getByText('Create card'))
    fireEvent.click(sendButton())

    await waitFor(() => expect(responseStatus(container).textContent).toContain('200 OK'))
    expect(http.last('POST', '/api/v1/debug-proxy/registry').body).toEqual({
      method: 'POST',
      path: '/rest/v1/cards',
      headers: { 'A2A-Version': '1.0' },
      body: { a: 1 },
    })
  })

  it('空 body 时不发送 body 字段', async () => {
    installFetchRoutes(routeDefaults())
    const sendAdapter = vi.fn(async () => ({ status: 200, kind: 'json', body: {} }))
    const { container } = renderConsole({ sendAdapter })
    await screen.findByText('http://registry:9004')

    fireEvent.click(screen.getByText('Create card'))
    fireEvent.click(reqTab('Body'))
    fireEvent.change(container.querySelector('.pm-json-area'), { target: { value: '   ' } })
    fireEvent.click(sendButton())

    await waitFor(() => expect(sendAdapter).toHaveBeenCalled())
    expect(sendAdapter.mock.calls[0][0]).toEqual({
      method: 'POST',
      path: '/rest/v1/cards',
      headers: { 'A2A-Version': '1.0' },
    })
  })

  it('非法 JSON 阻止发送并提示', async () => {
    installFetchRoutes(routeDefaults())
    const sendAdapter = vi.fn()
    const { container } = renderConsole({ sendAdapter })
    await screen.findByText('http://registry:9004')

    fireEvent.click(screen.getByText('Create card'))
    fireEvent.click(reqTab('Body'))
    fireEvent.change(container.querySelector('.pm-json-area'), { target: { value: 'not json' } })
    fireEvent.click(sendButton())

    const errorBox = container.querySelector('.pm-inline-error')
    expect(errorBox.textContent).toContain(i18n.t('postman.invalidBodyJson', { message: '' }).trim())
    expect(sendAdapter).not.toHaveBeenCalled()
  })

  it('发送异常展示错误文案', async () => {
    installFetchRoutes(routeDefaults())
    const sendAdapter = vi.fn(async () => {
      throw new Error('boom')
    })
    const { container } = renderConsole({ sendAdapter })
    await screen.findByText('http://registry:9004')

    fireEvent.click(sendButton())

    await waitFor(() => expect(container.querySelector('.pm-inline-error')).toHaveTextContent('boom'))
  })

  it('发送中按钮禁用并显示发送中文案', async () => {
    installFetchRoutes(routeDefaults())
    let resolveSend
    const sendAdapter = vi.fn(() => new Promise((resolve) => { resolveSend = resolve }))
    renderConsole({ sendAdapter })
    await screen.findByText('http://registry:9004')

    fireEvent.click(sendButton())
    expect(sendButton()).toHaveTextContent(i18n.t('postman.sending'))
    expect(sendButton()).toBeDisabled()

    await act(async () => {
      resolveSend({ status: 200, kind: 'json', body: {} })
    })
    expect(sendButton()).toHaveTextContent(i18n.t('postman.send'))
  })

  it('Ctrl+Enter / Cmd+Enter 触发发送，其它组合不触发', async () => {
    installFetchRoutes(routeDefaults())
    const sendAdapter = vi.fn(async () => ({ status: 200, kind: 'json', body: {} }))
    renderConsole({ sendAdapter })
    await screen.findByText('http://registry:9004')

    fireEvent.keyDown(window, { key: 'Enter' })
    expect(sendAdapter).not.toHaveBeenCalled()

    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true })
    await waitFor(() => expect(sendAdapter).toHaveBeenCalledTimes(1))

    fireEvent.keyDown(window, { key: 'Enter', metaKey: true })
    await waitFor(() => expect(sendAdapter).toHaveBeenCalledTimes(2))
  })

  it('状态码 0 表示转发失败并展示底层错误', async () => {
    installFetchRoutes(routeDefaults())
    const { container } = renderConsole({
      sendAdapter: vi.fn(async () => ({ status: 0, kind: 'json', body: { error: 'ECONNREFUSED' }, latencyMs: 3 })),
    })
    await screen.findByText('http://registry:9004')

    fireEvent.click(sendButton())

    await waitFor(() => expect(responseStatus(container)).toHaveTextContent(i18n.t('postman.transferFailed')))
    expect(container.querySelector('.pm-resp-status')).toHaveClass('err')
    expect(container.querySelector('.pm-resp-body').textContent).toContain('ECONNREFUSED')
  })

  it('stream 响应展示 transcript，未知状态码只显示数字', async () => {
    installFetchRoutes(routeDefaults())
    const sendAdapter = vi.fn(async () => ({
      status: 418,
      kind: 'stream',
      transcript: 'event: message\ndata: {}\n',
      body: null,
    }))
    const { container } = renderConsole({ sendAdapter })
    await screen.findByText('http://registry:9004')

    fireEvent.click(sendButton())

    await waitFor(() => expect(responseStatus(container).textContent).toBe('418'))
    expect(container.querySelector('.pm-resp-body').textContent).toBe('event: message\ndata: {}\n')
  })

  it('原始响应页签展示完整报文并可复制，复制成功 1.5s 后回退文案', async () => {
    installFetchRoutes(routeDefaults())
    const { container } = renderConsole({
      sendAdapter: vi.fn(async () => ({ status: 200, kind: 'json', body: { ok: true }, latencyMs: 9 })),
    })
    await screen.findByText('http://registry:9004')

    fireEvent.click(sendButton())
    await waitFor(() => expect(responseStatus(container).textContent).toContain('200 OK'))

    vi.useFakeTimers()
    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.copy') }))
    await act(async () => {
      await Promise.resolve()
    })

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('{\n  "ok": true\n}')
    expect(screen.getByRole('button', { name: i18n.t('postman.copied') })).toBeInTheDocument()

    // 切到原始响应页签后再复制，得到完整响应对象
    fireEvent.click(container.querySelectorAll('.pm-resp-tabs .pm-req-tab')[0])
    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.rawResponse') }))
    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.copied') }))
    await act(async () => {
      await Promise.resolve()
    })
    expect(navigator.clipboard.writeText.mock.calls[1][0]).toContain('"status": 200')

    await act(async () => {
      vi.advanceTimersByTime(1500)
    })
    expect(screen.getByRole('button', { name: i18n.t('postman.copy') })).toBeInTheDocument()
  })

  it('剪贴板不可用时不报错', async () => {
    installFetchRoutes(routeDefaults())
    navigator.clipboard.writeText = vi.fn(async () => {
      throw new Error('denied')
    })
    renderConsole({ sendAdapter: vi.fn(async () => ({ status: 200, kind: 'json', body: { ok: true } })) })
    await screen.findByText('http://registry:9004')

    fireEvent.click(sendButton())
    await waitFor(() => expect(screen.getByRole('button', { name: i18n.t('postman.copy') })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.copy') }))

    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalled())
    expect(screen.getByRole('button', { name: i18n.t('postman.copy') })).toBeInTheDocument()
  })
})

describe('AgentCard 表单模式', () => {
  function cardRoutes(extra = []) {
    return routeDefaults([
      {
        method: 'GET',
        match: '/api/v1/registry/samples',
        reply: jsonResponse([{ key: 'minimal', label: 'Minimal agent', card: CARD }]),
      },
      ...extra,
    ])
  }

  async function openCardEndpoint(container) {
    fireEvent.click(screen.getByText('Register card'))
    fireEvent.click(reqTab('Body'))
    await waitFor(() => expect(screen.getByRole('button', { name: i18n.t('postman.formEdit') })).toHaveClass('active'))
    return container
  }

  async function fillValidCard(container) {
    const sampleSelect = [...container.querySelectorAll('select')].find((el) =>
      [...el.options].some((option) => option.textContent === 'Minimal agent'),
    )
    await waitFor(() => expect(sampleSelect.options.length).toBeGreaterThan(1))
    fireEvent.change(sampleSelect, { target: { value: 'minimal' } })
    expect(screen.getByDisplayValue('Demo Agent')).toBeInTheDocument()
  }

  it('选择 AgentCard 端点后展示表单编辑器与样例外挂数据', async () => {
    installFetchRoutes(cardRoutes())
    const { container } = renderConsole({ enableAgentCard: true })
    await screen.findByText('http://registry:9004')

    await openCardEndpoint(container)

    expect(container.querySelector('.agentcard-form')).toBeInTheDocument()
    expect(await screen.findByRole('option', { name: 'Minimal agent' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText(i18n.t('postman.orgPlaceholder'))).toBeInTheDocument()
  })

  it('选择样例回填表单，选择空值回到空卡片', async () => {
    installFetchRoutes(cardRoutes())
    const { container } = renderConsole({ enableAgentCard: true })
    await screen.findByText('http://registry:9004')
    await openCardEndpoint(container)

    const sampleSelect = [...container.querySelectorAll('select')].find((el) => [...el.options].some((o) => o.textContent === 'Minimal agent'))
    fireEvent.change(sampleSelect, { target: { value: 'minimal' } })

    expect(screen.getByDisplayValue('Demo Agent')).toBeInTheDocument()

    fireEvent.change(sampleSelect, { target: { value: '' } })
    expect(screen.queryByDisplayValue('Demo Agent')).not.toBeInTheDocument()
  })

  it('raw JSON 页签输出 agentCards 包裹的报文，表单/JSON 双向切换', async () => {
    installFetchRoutes(cardRoutes())
    const { container } = renderConsole({ enableAgentCard: true })
    await screen.findByText('http://registry:9004')
    await openCardEndpoint(container)

    fireEvent.click(screen.getByRole('button', { name: /raw · JSON/ }))
    expect(container.querySelector('.pm-json-area').value).toContain('"agentCards"')

    fireEvent.change(container.querySelector('.pm-json-area'), {
      target: { value: JSON.stringify({ agentCards: [CARD] }) },
    })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.formEdit') }))
    expect(screen.getByDisplayValue('Demo Agent')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /raw · JSON/ }))
    fireEvent.change(container.querySelector('.pm-json-area'), { target: { value: JSON.stringify({ name: 'Raw Agent' }) } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.formEdit') }))
    expect(screen.getByDisplayValue('Raw Agent')).toBeInTheDocument()
  })

  it('JSON 非法或为空时切表单分别报错/给空卡片', async () => {
    installFetchRoutes(cardRoutes())
    const { container } = renderConsole({ enableAgentCard: true })
    await screen.findByText('http://registry:9004')
    await openCardEndpoint(container)

    fireEvent.click(screen.getByRole('button', { name: /raw · JSON/ }))
    fireEvent.change(container.querySelector('.pm-json-area'), { target: { value: '{oops' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.formEdit') }))
    expect(container.querySelector('.pm-inline-error').textContent).toBe(i18n.t('postman.jsonParseError'))

    fireEvent.change(container.querySelector('.pm-json-area'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.formEdit') }))
    expect(screen.getByPlaceholderText(i18n.t('agentCard.field.namePlaceholder'))).toHaveValue('')
  })

  it('加载已有卡片：参数缺失/成功/HTTP 失败/无卡片/异常各有提示', async () => {
    const state = { mode: 'ok' }
    installFetchRoutes(
      cardRoutes([
        {
          method: 'POST',
          match: '/api/v1/debug-proxy/registry',
          reply: () => {
            if (state.mode === 'throw') return jsonResponse({ detail: 'kaboom' }, 500)
            if (state.mode === 'http') return jsonResponse({ status: 404, kind: 'json', body: {} })
            if (state.mode === 'empty') return jsonResponse({ status: 200, kind: 'json', body: { agentCards: [] } })
            if (state.mode === 'text') return jsonResponse({ status: 200, kind: 'text', body: 'oops' })
            return jsonResponse({ status: 200, kind: 'json', body: { agentCards: [CARD] } })
          },
        },
      ]),
    )
    const { container } = renderConsole({ enableAgentCard: true })
    await screen.findByText('http://registry:9004')
    await openCardEndpoint(container)

    const orgInput = screen.getByPlaceholderText(i18n.t('postman.orgPlaceholder'))
    const nameInput = screen.getByPlaceholderText(i18n.t('postman.namePlaceholder'))
    const loadButton = screen.getByRole('button', { name: i18n.t('postman.loadExistingCard') })

    fireEvent.click(loadButton)
    expect(container.querySelector('.pm-inline-error').textContent).toBe(i18n.t('postman.enterOrgAndName'))

    fireEvent.change(orgInput, { target: { value: 'OpenAN' } })
    fireEvent.change(nameInput, { target: { value: 'Demo' } })
    fireEvent.click(loadButton)
    await waitFor(() => expect(screen.getByDisplayValue('Demo Agent')).toBeInTheDocument())

    // 依次切换后端的应答形态
    const replies = [
      ['http', i18n.t('postman.loadFailedHttp', { status: 404 })],
      ['empty', i18n.t('postman.cardNotFound')],
      ['text', i18n.t('postman.cardNotFound')],
      ['throw', 'kaboom'],
    ]
    for (const [mode, message] of replies) {
      state.mode = mode
      fireEvent.click(loadButton)
      await waitFor(() => expect(container.querySelector('.pm-inline-error').textContent).toBe(message))
    }
  })

  it('表单模式发送前做校验，校验失败不发请求', async () => {
    installFetchRoutes(cardRoutes())
    const sendAdapter = vi.fn()
    const { container } = renderConsole({ enableAgentCard: true, sendAdapter })
    await screen.findByText('http://registry:9004')
    await openCardEndpoint(container)

    fireEvent.click(sendButton())

    expect(container.querySelector('.pm-inline-error').textContent).toContain(i18n.t('agentCard.error.nameRequired'))
    expect(sendAdapter).not.toHaveBeenCalled()
  })

  it('样例回填的合法卡片可直接发送，载荷包成 agentCards', async () => {
    installFetchRoutes(cardRoutes())
    const sendAdapter = vi.fn(async () => ({ status: 200, kind: 'json', body: {} }))
    const { container } = renderConsole({ enableAgentCard: true, sendAdapter })
    await screen.findByText('http://registry:9004')
    await openCardEndpoint(container)
    await fillValidCard(container)
    fireEvent.click(sendButton())

    await waitFor(() => expect(sendAdapter).toHaveBeenCalled())
    expect(sendAdapter.mock.calls[0][0].body.agentCards[0].name).toBe('Demo Agent')
  })

  it('duplicate agent 响应给出切换 PUT / 注销重注册 / 忽略三个处置', async () => {
    installFetchRoutes(cardRoutes())
    const sendAdapter = vi.fn(async () => ({
      status: 409,
      kind: 'json',
      body: { detail: 'duplicate agent (OpenAN, Demo Agent)' },
    }))
    const { container } = renderConsole({ enableAgentCard: true, sendAdapter })
    await screen.findByText('http://registry:9004')
    await openCardEndpoint(container)
    await fillValidCard(container)

    fireEvent.click(sendButton())
    await waitFor(() => expect(container.querySelector('.pm-action-hint')).toBeInTheDocument())
    // 现状：匹配到的第一个捕获组被当作 name、第二个当作 org，展示为 name / org
    expect(container.querySelector('.pm-action-hint').textContent).toContain('Demo Agent / OpenAN')

    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.switchToUpdate') }))
    expect(methodSelect(container)).toHaveValue('PUT')
    expect(pathInput(container)).toHaveValue('/rest/v1/registry-center/agent-cards/Demo%20Agent/OpenAN')
    expect(container.querySelector('.pm-action-hint')).not.toBeInTheDocument()

    fireEvent.click(sendButton())
    await waitFor(() => expect(container.querySelector('.pm-action-hint')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.ignore') }))
    expect(container.querySelector('.pm-action-hint')).not.toBeInTheDocument()
  })

  it('错误体 errors.error[0].errorMessage 也能识别重复卡片', async () => {
    installFetchRoutes(cardRoutes())
    const sendAdapter = vi.fn(async () => ({
      status: 409,
      kind: 'json',
      body: { errors: { error: [{ errorMessage: 'duplicate agent (Org, Name)' }] } },
    }))
    const { container } = renderConsole({ enableAgentCard: true, sendAdapter })
    await screen.findByText('http://registry:9004')
    await openCardEndpoint(container)
    await fillValidCard(container)

    fireEvent.click(sendButton())

    await waitFor(() => expect(container.querySelector('.pm-action-hint').textContent).toContain('Name / Org'))
  })

  it('非重复类 409 不出现处置提示', async () => {
    installFetchRoutes(cardRoutes())
    const sendAdapter = vi.fn(async () => ({ status: 409, kind: 'json', body: { detail: 'conflict elsewhere' } }))
    const { container } = renderConsole({ enableAgentCard: true, sendAdapter })
    await screen.findByText('http://registry:9004')
    await openCardEndpoint(container)
    await fillValidCard(container)

    fireEvent.click(sendButton())
    await waitFor(() => expect(responseStatus(container).textContent).toContain('409'))

    expect(container.querySelector('.pm-action-hint')).not.toBeInTheDocument()
  })

  it('非 JSON 响应体不解析重复卡片详情', async () => {
    installFetchRoutes(cardRoutes())
    const sendAdapter = vi.fn(async () => ({ status: 409, kind: 'text', body: 'conflict as text' }))
    const { container } = renderConsole({ enableAgentCard: true, sendAdapter })
    await screen.findByText('http://registry:9004')
    await openCardEndpoint(container)
    await fillValidCard(container)

    fireEvent.click(sendButton())
    await waitFor(() => expect(responseStatus(container).textContent).toContain('409'))

    expect(container.querySelector('.pm-action-hint')).not.toBeInTheDocument()
    expect(container.querySelector('.pm-resp-body').textContent).toBe('conflict as text')
  })

  it('raw JSON 为标量时切表单得到空卡片', async () => {
    installFetchRoutes(cardRoutes())
    const { container } = renderConsole({ enableAgentCard: true })
    await screen.findByText('http://registry:9004')
    await openCardEndpoint(container)

    fireEvent.click(screen.getByRole('button', { name: /raw · JSON/ }))
    fireEvent.change(container.querySelector('.pm-json-area'), { target: { value: '42' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.formEdit') }))

    expect(screen.getByPlaceholderText(i18n.t('agentCard.field.namePlaceholder'))).toHaveValue('')
  })

  it('AgentCard 端点的 raw JSON 也支持高亮预览', async () => {
    installFetchRoutes(cardRoutes())
    const { container } = renderConsole({ enableAgentCard: true })
    await screen.findByText('http://registry:9004')
    await openCardEndpoint(container)

    fireEvent.click(screen.getByRole('button', { name: /raw · JSON/ }))
    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.highlightPreview') }))

    expect(container.querySelector('.pm-json-preview').textContent).toContain('"agentCards"')
  })

  it('注销并重注册：先 DELETE 再重新发送；DELETE 失败时提示', async () => {
    let deleteFails = false
    const http = installFetchRoutes(
      cardRoutes([
        {
          method: 'POST',
          match: '/api/v1/debug-proxy/registry',
          reply: (request) =>
            request.body && request.body.method === 'DELETE' && deleteFails
              ? jsonResponse({ detail: 'cannot delete' }, 500)
              : jsonResponse({ status: 200, kind: 'json', body: { deleted: true } }),
        },
      ]),
    )
    let attempt = 0
    const sendAdapter = vi.fn(async () => {
      attempt += 1
      if (attempt % 2 === 1) return { status: 409, kind: 'json', body: { detail: 'duplicate agent (OpenAN, Demo Agent)' } }
      return { status: 200, kind: 'json', body: { ok: true } }
    })
    const { container } = renderConsole({ enableAgentCard: true, sendAdapter })
    await screen.findByText('http://registry:9004')
    await openCardEndpoint(container)
    await fillValidCard(container)

    fireEvent.click(sendButton())
    await waitFor(() => expect(container.querySelector('.pm-action-hint')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.deregisterAndReregister') }))

    await waitFor(() => expect(sendAdapter).toHaveBeenCalledTimes(2))
    expect(http.last('POST', '/api/v1/debug-proxy/registry').body.method).toBe('DELETE')
    expect(responseStatus(container).textContent).toContain('200 OK')

    // DELETE 失败：只保留错误提示，不重新发送
    fireEvent.click(sendButton())
    await waitFor(() => expect(container.querySelector('.pm-action-hint')).toBeInTheDocument())
    deleteFails = true
    fireEvent.click(screen.getByRole('button', { name: i18n.t('postman.deregisterAndReregister') }))
    await waitFor(() => expect(container.querySelector('.pm-inline-error')).toHaveTextContent('cannot delete'))
    expect(sendAdapter).toHaveBeenCalledTimes(3)
  })
})

describe('历史记录', () => {
  function historyItem(overrides = {}) {
    return {
      id: 7,
      latencyMs: 12,
      createdAt: '2026-12-02T10:20:30.456Z',
      templateUri: 'Task-T/x/v1',
      requestBody: {
        method: 'POST',
        path: '/rest/v1/cards',
        headers: { 'X-A': '1' },
        body: { a: 1 },
      },
      responseBody: {
        status: 200,
        response: { status: 200, kind: 'json', body: { ok: true }, latencyMs: 12 },
      },
      ...overrides,
    }
  }

  async function openHistory(items) {
    const http = installFetchRoutes(
      routeDefaults([{ method: 'GET', match: '/api/v1/history', reply: jsonResponse({ items }) }]),
    )
    const view = renderConsole()
    await screen.findByText('http://registry:9004')
    fireEvent.click(document.querySelectorAll('.pm-tab-btn')[1])
    return { http, ...view }
  }

  it('历史列表展示方法/路径/状态/耗时/时间，点击回放请求与响应', async () => {
    const { container } = await openHistory([historyItem()])

    expect(container.querySelector('.pm-hist-path').textContent).toBe('/rest/v1/cards')
    expect(container.querySelector('.pm-hist-meta').textContent).toContain('200')
    expect(container.querySelector('.pm-hist-meta').textContent).toContain('12ms')
    expect(container.querySelector('.pm-hist-meta').textContent).toContain('12-02 10:20:30')

    fireEvent.click(container.querySelector('.pm-hist-item'))

    expect(container.querySelector('.pm-hist-banner').textContent).toContain('7')
    expect(methodSelect(container)).toHaveValue('POST')
    expect(pathInput(container)).toHaveValue('/rest/v1/cards')
    expect(responseStatus(container).textContent).toContain('200 OK')

    fireEvent.click(screen.getByRole('button', { name: i18n.t('common.close') }))
    expect(container.querySelector('.pm-hist-banner')).not.toBeInTheDocument()
  })

  it('历史回填请求头与 body，extractRequest 决定端点/行标签/报文', async () => {
    const extractRequest = (item) =>
      item.id === 8
        ? { method: 'PUT', path: '/rest/v1/cards/OpenAN/Demo-Agent', body: { b: 2 }, endpointKey: 'update', rowLabel: 'row-label' }
        : null
    const http = installFetchRoutes(
      routeDefaults([
        {
          method: 'GET',
          match: '/api/v1/history',
          reply: jsonResponse({
            items: [
              historyItem({ id: 8, responseBody: null }),
              historyItem({ id: 9, requestBody: { method: 'PATCH', path: '/x?a=1', headers: { H: 'v' }, body: { z: 9 } }, responseBody: null }),
            ],
          }),
        },
      ]),
    )
    const { container } = renderConsole({ extractRequest })
    await screen.findByText('http://registry:9004')
    fireEvent.click(document.querySelectorAll('.pm-tab-btn')[1])

    expect(screen.getByText('row-label')).toBeInTheDocument()

    fireEvent.click(screen.getAllByText('row-label')[0].closest('.pm-hist-item'))
    expect(methodSelect(container)).toHaveValue('PUT')
    expect(pathInput(container)).toHaveValue('/rest/v1/cards/OpenAN/Demo-Agent')

    fireEvent.click(container.querySelectorAll('.pm-hist-item')[1])
    expect(methodSelect(container)).toHaveValue('PATCH')
    expect(pathInput(container)).toHaveValue('/x?a=1')

    fireEvent.click(reqTab('Body'))
    expect(container.querySelector('.pm-json-preview').textContent).toContain('"z": 9')

    fireEvent.click(reqTab('Headers'))
    expect(container.querySelector('input[value="H"]')).toBeInTheDocument()
    expect(http.calls.length).toBeGreaterThan(0)
  })

  it('Mock Agent 入站记录（无 response 包装）也能展示响应', async () => {
    const { container } = await openHistory([
      historyItem({
        id: 21,
        requestBody: { templateUri: 'Notification-T/x/v1', promptText: 'hello' },
        responseBody: { state: 'TASK_STATE_COMPLETED', message: 'done' },
      }),
    ])

    fireEvent.click(container.querySelector('.pm-hist-item'))

    expect(responseStatus(container).textContent).toBe('null')
    expect(container.querySelector('.pm-resp-status')).toHaveClass('err')
    expect(container.querySelector('.pm-resp-body').textContent).toContain('TASK_STATE_COMPLETED')
  })

  it('历史条目字段缺失时使用兜底展示', async () => {
    const { container } = await openHistory([
      { id: 1, requestBody: { path: '/p' } },
      { id: 2, templateUri: 'T/x' },
      { id: 3, latencyMs: 0, responseBody: { status: 204 } },
    ])

    const rows = [...container.querySelectorAll('.pm-hist-path')].map((node) => node.textContent)
    expect(rows).toEqual(['/p', 'T/x', '-'])
    expect(container.querySelectorAll('.pm-hist-meta')[0].textContent).toContain('-')
    expect(container.querySelectorAll('.pm-hist-meta')[2].textContent).toContain('0ms')
    expect(container.querySelectorAll('.pm-hist-meta')[2].textContent).toContain('204')
  })

  it('历史里的 AgentCard 报文会回到表单模式，缺失时给空卡片', async () => {
    const extractRequest = (item) => ({
      method: 'POST',
      path: '/rest/v1/cards/register',
      endpointKey: 'card',
      body: item.requestBody.request,
    })
    installFetchRoutes(
      routeDefaults([
        {
          method: 'GET',
          match: '/api/v1/history',
          reply: jsonResponse({
            items: [
              { id: 31, requestBody: { request: { agentCards: [CARD] } } },
              { id: 32, requestBody: { request: {} } },
            ],
          }),
        },
        { method: 'GET', match: '/api/v1/registry/samples', reply: jsonResponse([{ key: 's1', label: 'Sample X', card: {} }]) },
      ]),
    )
    renderConsole({ enableAgentCard: true, extractRequest })
    await screen.findByText('http://registry:9004')
    fireEvent.click(document.querySelectorAll('.pm-tab-btn')[1])

    await waitFor(() => expect(document.querySelectorAll('.pm-hist-item')).toHaveLength(2))
    fireEvent.click(document.querySelectorAll('.pm-hist-item')[0])
    fireEvent.click(reqTab('Body'))
    expect(screen.getByDisplayValue('Demo Agent')).toBeInTheDocument()
    // 等样例数据加载完成，避免状态更新落在测试之外
    expect(await screen.findByRole('option', { name: 'Sample X' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /raw · JSON/ }))
    expect(screen.queryByPlaceholderText(i18n.t('agentCard.field.namePlaceholder'))).not.toBeInTheDocument()

    fireEvent.click(document.querySelectorAll('.pm-hist-item')[1])
    expect(document.querySelector('.pm-hist-banner').textContent).toContain('32')
    expect(screen.getByPlaceholderText(i18n.t('agentCard.field.namePlaceholder'))).toHaveValue('')
  })

  it('历史加载失败展示错误，刷新按钮与窗口聚焦都会重新拉取', async () => {
    let fail = true
    const http = installFetchRoutes(
      routeDefaults([
        {
          method: 'GET',
          match: '/api/v1/history',
          reply: () => (fail ? jsonResponse({ detail: 'history down' }, 500) : jsonResponse({ items: [] })),
        },
      ]),
    )
    const { container } = renderConsole()
    await screen.findByText('http://registry:9004')
    fireEvent.click(document.querySelectorAll('.pm-tab-btn')[1])

    const [prefix, suffix] = i18n.t('postman.historyLoadFailed').split('{{error}}')
    expect(container.querySelector('.pm-hist-error').textContent).toBe(`${prefix}history down${suffix}`)

    const before = http.find('GET', '/api/v1/history').length
    fail = false
    fireEvent.click(screen.getByRole('button', { name: new RegExp(i18n.t('common.refresh')) }))
    await waitFor(() => expect(http.find('GET', '/api/v1/history').length).toBe(before + 1))
    await waitFor(() => expect(container.querySelector('.pm-hist-error')).not.toBeInTheDocument())

    fireEvent(window, new Event('focus'))
    await waitFor(() => expect(http.find('GET', '/api/v1/history').length).toBe(before + 2))
  })

  it('历史为空时给出空态提示', async () => {
    const { container } = await openHistory([])

    expect(container.querySelector('.pm-hist').textContent).toContain(i18n.t('postman.noHistory'))
  })
})

describe('外部注入请求报文', () => {
  it('injectSignal 变化时回填 body 并切到 body 页签，token 为空时忽略', async () => {
    installFetchRoutes(routeDefaults())
    const { container, rerender } = renderConsole({ injectSignal: { token: 1, body: { message: { text: 'picked' } } } })
    await screen.findByText('http://registry:9004')

    expect(reqTab('Body')).toHaveClass('active')

    // GET 端点不渲染 body 编辑器，先切到带请求体的端点
    fireEvent.click(screen.getByText('Create card'))

    rerender(consoleElement({ injectSignal: { token: 2, body: { message: { text: 'second' } } } }))
    expect(container.querySelector('.pm-json-area').value).toContain('"second"')

    rerender(consoleElement({ injectSignal: { token: null, body: { message: 'ignored' } } }))
    expect(container.querySelector('.pm-json-area').value).toContain('"second"')
  })
})
