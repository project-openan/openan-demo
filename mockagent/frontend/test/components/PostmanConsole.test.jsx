// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import PostmanConsole from '../../src/components/PostmanConsole.jsx'
import { installServer, response } from '../helpers.js'

const TARGETS = {
  registryUrl: 'http://rc:5000',
  orchestrationUrl: 'http://oc:5001',
  executionHostUrl: 'http://a2a:9100',
  ontologyUrl: 'http://ot:8787',
}

const ENDPOINTS = [
  { key: 'list', label: '列表接口', method: 'GET', path: '/api/list?name=&organization=', note: '支持 name/organization 过滤' },
  { key: 'create', label: '创建接口', method: 'POST', path: '/api/create', exampleBody: { name: 'demo' } },
  { key: 'remove', label: '删除接口', method: 'DELETE', path: '/api/remove' },
]

const FOLDERS = [{ key: 'cards', label: '卡片管理', items: ['list', 'create', 'remove'] }]

const PROXY_URL = '/debug/api/v1/debug-proxy/registry'
const HISTORY_URL = '/debug/api/v1/history?feature=registry&limit=100'

function proxyResult(overrides = {}) {
  return {
    status: 200,
    kind: 'json',
    body: { ok: true },
    latencyMs: 9,
    contentType: 'application/json; charset=utf-8',
    ...overrides,
  }
}

function consoleServer(options = {}) {
  const {
    targets = TARGETS,
    history = { items: [] },
    proxy = () => response(proxyResult()),
  } = options
  return installServer((call) => {
    if (call.path === '/debug/api/v1/settings/service-urls') return response(targets)
    if (call.path === HISTORY_URL) return response(history)
    if (call.path === PROXY_URL) return proxy(call)
    throw new Error(`unexpected request: ${call.method} ${call.path}`)
  })
}

const proxyCalls = (calls) => calls.filter((call) => call.path === PROXY_URL)
const historyCalls = (calls) => calls.filter((call) => call.path === HISTORY_URL)

async function renderConsole(props = {}) {
  const utils = render(
    <PostmanConsole
      feature="registry"
      title="注册中心调测"
      subtitle="Agent 卡片注册 / 查询"
      targetKey="registryUrl"
      targetLabel="registry"
      endpoints={ENDPOINTS}
      folders={FOLDERS}
      {...props}
    />,
  )
  // 挂载时的 settings/history 请求在微任务里 setState，等它们落定后再返回，避免 act 告警
  await act(async () => {
    for (let i = 0; i < 10; i += 1) await Promise.resolve()
  })
  return utils
}

const sendButton = () => screen.getByRole('button', { name: /^发送/ })
const pathInput = () => screen.getByPlaceholderText('/rest/v1/...')
const methodSelect = () => screen.getAllByRole('combobox')[0]
const bodyTextarea = () => screen.getByPlaceholderText(/^请求 body/)
const responsePre = () => document.querySelector('.pm-resp-body pre')

async function selectEndpoint(label) {
  fireEvent.click(screen.getAllByText(label)[0])
  await act(async () => {})
}

function openBodyTab() {
  fireEvent.click(screen.getAllByText('Body')[0])
}

describe('PostmanConsole chrome', () => {
  it('renders the title, subtitle, target chip and resolved target url', async () => {
    consoleServer()
    const { container } = await renderConsole({ footer: <div>注册中心门户</div> })

    expect(screen.getByText('注册中心调测')).toBeInTheDocument()
    expect(screen.getByText('Agent 卡片注册 / 查询')).toBeInTheDocument()
    expect(screen.getAllByText('{{registry}}').length).toBeGreaterThanOrEqual(1)
    expect(await screen.findByTitle('http://rc:5000')).toBeInTheDocument()
    expect(screen.getByText('注册中心门户')).toBeInTheDocument()
    expect(container.querySelector('.pm-target-url')).toHaveTextContent('http://rc:5000')
  })

  it('shows 加载中… before the settings resolve and 未知 when they fail', async () => {
    installServer(() => response({ detail: 'settings down' }, 500))
    render(
      <PostmanConsole
        feature="registry"
        title="注册中心调测"
        subtitle="Agent 卡片注册 / 查询"
        targetKey="registryUrl"
        targetLabel="registry"
        endpoints={ENDPOINTS}
        folders={FOLDERS}
      />,
    )

    expect(screen.getByText('加载中…')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTitle('未知')).toHaveTextContent('未知'))
  })

  it('prefers targetOverride over the resolved service url', async () => {
    consoleServer()
    await renderConsole({ targetOverride: '内嵌 Mock Agent（默认）' })

    expect(await screen.findByTitle('内嵌 Mock Agent（默认）')).toHaveTextContent('内嵌 Mock Agent（默认）')
  })

  it('renders the endpoint collection and collapses/expands a folder', async () => {
    consoleServer()
    await renderConsole()

    expect(screen.getByText('卡片管理')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('列表接口')).toBeInTheDocument()
    expect(screen.getByText('创建接口')).toBeInTheDocument()

    fireEvent.click(screen.getByText('卡片管理'))
    expect(screen.queryByText('列表接口')).toBeNull()

    fireEvent.click(screen.getByText('卡片管理'))
    expect(screen.getByText('列表接口')).toBeInTheDocument()
  })

  it('falls back to a single folder when the caller passes no folders', async () => {
    consoleServer()
    await renderConsole({ folders: undefined })

    // 侧栏 tab 与默认文件夹同名（接口集合），取文件夹那一个
    expect(screen.getAllByText('接口集合')).toHaveLength(2)
    expect(screen.getByText('列表接口')).toBeInTheDocument()
  })

  it('shows the note of the selected endpoint and hides it for endpoints without note', async () => {
    consoleServer()
    await renderConsole()

    expect(screen.getByText(/支持 name\/organization 过滤/)).toBeInTheDocument()

    await selectEndpoint('创建接口')
    expect(screen.queryByText(/支持 name\/organization 过滤/)).toBeNull()
  })

  it('fills method, path and example body when an endpoint is selected', async () => {
    consoleServer()
    await renderConsole()

    await selectEndpoint('创建接口')
    openBodyTab()

    expect(methodSelect()).toHaveValue('POST')
    expect(pathInput()).toHaveValue('/api/create')
    expect(bodyTextarea()).toHaveValue('{\n  "name": "demo"\n}')
  })

  it('tells the user that GET and DELETE requests carry no body', async () => {
    consoleServer()
    await renderConsole()

    openBodyTab()
    expect(screen.getByText('GET 请求不携带 body')).toBeInTheDocument()

    await selectEndpoint('删除接口')
    openBodyTab()
    expect(screen.getByText('DELETE 请求不携带 body')).toBeInTheDocument()
  })

  it('renders topbarExtra next to the target selector', async () => {
    consoleServer()
    await renderConsole({ topbarExtra: <span>被测智能体：</span> })

    expect(screen.getByText('被测智能体：')).toBeInTheDocument()
  })
})

describe('PostmanConsole query params', () => {
  it('parses the query string into editable rows once the endpoint is applied', async () => {
    consoleServer()
    await renderConsole()

    await selectEndpoint('列表接口')

    expect(screen.getByDisplayValue('name')).toBeInTheDocument()
    expect(screen.getByDisplayValue('organization')).toBeInTheDocument()
    const paramsTab = screen.getByRole('button', { name: /^Params/ })
    expect(within(paramsTab).getByText('2')).toBeInTheDocument()
  })

  it('keeps the path input in sync when a param value changes', async () => {
    consoleServer()
    await renderConsole()
    await selectEndpoint('列表接口')

    fireEvent.change(screen.getAllByPlaceholderText('值')[0], { target: { value: 'RAN' } })

    expect(pathInput()).toHaveValue('/api/list?name=RAN&organization=')
  })

  it('drops disabled params from the rebuilt path', async () => {
    consoleServer()
    await renderConsole()
    await selectEndpoint('列表接口')

    fireEvent.click(screen.getAllByTitle('启用/禁用')[0])

    expect(pathInput()).toHaveValue('/api/list?organization=')
  })

  it('drops a removed param row from the rebuilt path', async () => {
    consoleServer()
    await renderConsole()
    await selectEndpoint('列表接口')

    fireEvent.click(screen.getAllByTitle('删除')[0])
    expect(pathInput()).toHaveValue('/api/list?organization=')

    fireEvent.click(screen.getAllByTitle('删除')[0])
    expect(pathInput()).toHaveValue('/api/list')
    expect(screen.getByText('无条目，可在下方添加')).toBeInTheDocument()
  })

  it('adds an empty row that stays out of the path until it has a key', async () => {
    consoleServer()
    await renderConsole()
    await selectEndpoint('列表接口')

    fireEvent.click(screen.getByText('+ 添加'))

    expect(screen.getAllByPlaceholderText('name / organization …')).toHaveLength(3)
    expect(pathInput()).toHaveValue('/api/list?name=&organization=')
  })

  it('re-parses the query params when the path is typed by hand', async () => {
    consoleServer()
    await renderConsole()

    fireEvent.change(pathInput(), { target: { value: '/api/list?name=RAN&organization=OpenAN' } })

    expect(pathInput()).toHaveValue('/api/list?name=RAN&organization=OpenAN')
    expect(screen.getByDisplayValue('RAN')).toBeInTheDocument()
    expect(screen.getByDisplayValue('OpenAN')).toBeInTheDocument()
    const paramsTab = screen.getByRole('button', { name: /^Params/ })
    expect(within(paramsTab).getByText('2')).toBeInTheDocument()
  })

  it('leaves the history view when the path is edited', async () => {
    consoleServer({ history: { items: [HISTORY_ITEM] } })
    await renderConsole()

    fireEvent.click(screen.getByRole('button', { name: /历史/ }))
    fireEvent.click(await screen.findByText('/api/create'))
    expect(screen.getByText(/正在查看历史记录 #1/)).toBeInTheDocument()

    fireEvent.change(pathInput(), { target: { value: '/api/create?draft=1' } })

    expect(screen.queryByText(/正在查看历史记录/)).toBeNull()
  })

  it('resets the request to its endpoint defaults with the new-request button', async () => {
    await consoleServer()
    await renderConsole()
    await selectEndpoint('创建接口')
    openBodyTab()

    fireEvent.change(pathInput(), { target: { value: '/tmp/edited' } })
    fireEvent.change(bodyTextarea(), { target: { value: '{"edited":true}' } })
    fireEvent.click(screen.getByRole('button', { name: '＋ 新请求' }))

    expect(pathInput()).toHaveValue('/api/create')
    expect(bodyTextarea()).toHaveValue('{\n  "name": "demo"\n}')
  })

  it('appends a fresh row after the last row gets a key', async () => {
    consoleServer()
    await renderConsole()
    await selectEndpoint('列表接口')

    fireEvent.change(screen.getAllByPlaceholderText('name / organization …')[1], { target: { value: 'org' } })

    expect(pathInput()).toHaveValue('/api/list?name=&org=')
    expect(screen.getAllByPlaceholderText('name / organization …')).toHaveLength(3)
  })
})

describe('PostmanConsole sending', () => {
  it('posts the selected method, path and parsed body, then renders the response', async () => {
    const { calls } = consoleServer()
    await renderConsole()

    await selectEndpoint('创建接口')
    openBodyTab()
    fireEvent.change(bodyTextarea(), { target: { value: '{"name":"ran"}' } })
    fireEvent.click(sendButton())

    await waitFor(() => expect(proxyCalls(calls)).toHaveLength(1))
    expect(proxyCalls(calls)[0].body).toEqual({ method: 'POST', path: '/api/create', body: { name: 'ran' } })

    expect(await screen.findByText('200 OK')).toBeInTheDocument()
    expect(screen.getByText('9 ms')).toBeInTheDocument()
    expect(screen.getByText('json')).toBeInTheDocument()
    expect(screen.getByText('application/json')).toBeInTheDocument()
    expect(responsePre()).toHaveTextContent('"ok": true')
  })

  it('sends an empty body when the editor is cleared', async () => {
    const { calls } = consoleServer()
    await renderConsole()

    await selectEndpoint('创建接口')
    openBodyTab()
    fireEvent.change(bodyTextarea(), { target: { value: '   ' } })
    fireEvent.click(sendButton())

    await waitFor(() => expect(proxyCalls(calls)).toHaveLength(1))
    expect(proxyCalls(calls)[0].body).toEqual({ method: 'POST', path: '/api/create' })
  })

  it('sends only enabled custom headers and keeps the default example body', async () => {
    const { calls } = consoleServer()
    await renderConsole()

    await selectEndpoint('创建接口')
    fireEvent.click(screen.getByText('Headers'))
    fireEvent.change(screen.getByPlaceholderText('Header 名，如 X-Debug'), { target: { value: 'X-Debug' } })
    fireEvent.change(screen.getAllByPlaceholderText('值')[0], { target: { value: 'on' } })

    fireEvent.change(screen.getAllByPlaceholderText('Header 名，如 X-Debug')[1], { target: { value: 'X-Off' } })
    fireEvent.change(screen.getAllByPlaceholderText('值')[1], { target: { value: 'off' } })
    fireEvent.click(screen.getAllByTitle('启用/禁用')[1])

    fireEvent.click(sendButton())

    await waitFor(() => expect(proxyCalls(calls)).toHaveLength(1))
    expect(proxyCalls(calls)[0].body).toEqual({
      method: 'POST',
      path: '/api/create',
      headers: { 'X-Debug': 'on' },
      body: { name: 'demo' },
    })
    const headersTab = screen.getByRole('button', { name: /^Headers/ })
    expect(within(headersTab).getByText('1')).toBeInTheDocument()
  })

  it('rejects a body that is not valid JSON without sending it', async () => {
    const { calls } = consoleServer()
    await renderConsole()

    await selectEndpoint('创建接口')
    openBodyTab()
    fireEvent.change(bodyTextarea(), { target: { value: '{oops' } })
    fireEvent.click(sendButton())

    expect(await screen.findByText(/请求 body 不是合法 JSON/)).toBeInTheDocument()
    expect(proxyCalls(calls)).toHaveLength(0)
  })

  it('uses sendAdapter when the caller supplies one', async () => {
    const { calls } = consoleServer()
    const sendAdapter = vi.fn(async () => ({ status: 201, kind: 'json', body: { accepted: true } }))
    await renderConsole({ sendAdapter })

    await selectEndpoint('创建接口')
    fireEvent.click(sendButton())

    await waitFor(() => expect(sendAdapter).toHaveBeenCalledTimes(1))
    expect(sendAdapter.mock.calls[0][0]).toEqual({ method: 'POST', path: '/api/create', body: { name: 'demo' } })
    expect(await screen.findByText('201 Created')).toBeInTheDocument()
    expect(proxyCalls(calls)).toHaveLength(0)
  })

  it('reports a refused connection and renders the underlying error', async () => {
    consoleServer({ proxy: () => response(proxyResult({ status: 0, kind: 'json', body: { error: 'connect ECONNREFUSED' } })) })
    await renderConsole()

    fireEvent.click(sendButton())

    expect(await screen.findByText('传输失败')).toBeInTheDocument()
    expect(screen.getByText(/connect ECONNREFUSED/)).toBeInTheDocument()
  })

  it('renders the API error message when the proxy request fails', async () => {
    consoleServer({ proxy: () => response({ detail: 'proxy unavailable' }, 502) })
    await renderConsole()

    fireEvent.click(sendButton())

    expect(await screen.findByText('proxy unavailable')).toBeInTheDocument()
  })

  it('renders an SSE transcript for stream responses', async () => {
    consoleServer({ proxy: () => response(proxyResult({ kind: 'stream', transcript: 'event: message\ndata: {}\n', contentType: 'text/event-stream' })) })
    await renderConsole()

    fireEvent.click(sendButton())

    expect(await screen.findByText(/event: message/)).toBeInTheDocument()
    expect(screen.getByText('stream')).toBeInTheDocument()
    expect(screen.getByText('text/event-stream')).toBeInTheDocument()
  })

  it('renders a text response body verbatim', async () => {
    consoleServer({ proxy: () => response(proxyResult({ kind: 'text', body: 'plain text response' })) })
    await renderConsole()

    fireEvent.click(sendButton())

    expect(await screen.findByText('plain text response')).toBeInTheDocument()
  })

  it('pretty prints a non-string body of a non-json response', async () => {
    consoleServer({ proxy: () => response(proxyResult({ kind: 'proto', body: { nested: 1 } })) })
    await renderConsole()

    fireEvent.click(sendButton())

    await screen.findByText('proto')
    expect(responsePre()).toHaveTextContent('"nested": 1')
  })

  it('shows the bare http code when the status has no status text', async () => {
    consoleServer({ proxy: () => response(proxyResult({ status: 418, body: { teapot: true } })) })
    await renderConsole()

    fireEvent.click(sendButton())

    expect(await screen.findByText('418')).toBeInTheDocument()
  })

  it('marks non-2xx responses with the error status class', async () => {
    consoleServer({ proxy: () => response(proxyResult({ status: 500, body: { detail: 'boom' } })) })
    const { container } = await renderConsole()

    fireEvent.click(sendButton())

    expect(await screen.findByText('500 Internal Server Error')).toBeInTheDocument()
    expect(container.querySelector('.pm-resp-status')).toHaveClass('err')
  })

  it('shows the empty response placeholder before the first send', async () => {
    consoleServer()
    await renderConsole()

    expect(screen.getByText('点击「发送」获取响应（快捷键 Ctrl+Enter）')).toBeInTheDocument()
    expect(screen.getByText('响应')).toBeInTheDocument()
  })

  it('formats small response payloads in bytes', async () => {
    consoleServer({ proxy: () => response(proxyResult({ body: { ok: true } })) })
    await renderConsole()

    fireEvent.click(sendButton())

    expect(await screen.findByText('16 B')).toBeInTheDocument()
  })

  it('formats kilobyte payloads with one decimal', async () => {
    consoleServer({ proxy: () => response(proxyResult({ kind: 'text', body: 'x'.repeat(2048) })) })
    await renderConsole()

    fireEvent.click(sendButton())

    expect(await screen.findByText('2.0 KB')).toBeInTheDocument()
  })

  it('formats megabyte payloads with two decimals', async () => {
    consoleServer({ proxy: () => response(proxyResult({ kind: 'text', body: 'x'.repeat(1024 * 1024 * 2) })) })
    await renderConsole()

    fireEvent.click(sendButton())

    expect(await screen.findByText('2.00 MB')).toBeInTheDocument()
  })

  it('triggers a send with Ctrl+Enter', async () => {
    const { calls } = consoleServer()
    await renderConsole()

    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true })

    await waitFor(() => expect(proxyCalls(calls)).toHaveLength(1))
  })

  it('disables the send button while the request is in flight', async () => {
    let release
    const pending = new Promise((resolve) => {
      release = () => resolve(response(proxyResult()))
    })
    consoleServer({ proxy: () => pending })
    await renderConsole()

    fireEvent.click(sendButton())

    expect(screen.getByRole('button', { name: '发送中…' })).toBeDisabled()

    await act(async () => {
      release()
      await pending
    })

    await waitFor(() => expect(screen.getByRole('button', { name: '发送' })).toBeEnabled())
  })

  it('copies the response body and resets the hint after 1.5s', async () => {
    consoleServer()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await renderConsole()

    fireEvent.click(sendButton())
    await screen.findByText('200 OK')

    vi.useFakeTimers()
    fireEvent.click(screen.getByText('复制'))
    await act(async () => {
      await Promise.resolve()
    })

    expect(writeText).toHaveBeenCalledWith('{\n  "ok": true\n}')
    expect(screen.getByText('已复制 ✓')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(screen.getByText('复制')).toBeInTheDocument()
  })

  it('keeps the copy button idle when the clipboard is unavailable', async () => {
    consoleServer()
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
      configurable: true,
    })
    await renderConsole()

    fireEvent.click(sendButton())
    await screen.findByText('200 OK')
    fireEvent.click(screen.getByText('复制'))

    await waitFor(() => expect(screen.getByText('复制')).toBeInTheDocument())
  })

  it('switches to the raw response tab', async () => {
    consoleServer()
    await renderConsole()

    fireEvent.click(sendButton())
    await screen.findByText('200 OK')
    fireEvent.click(screen.getByText('原始响应'))

    expect(responsePre()).toHaveTextContent('"latencyMs": 9')
  })

  it('toggles the highlighted body preview of the request', async () => {
    consoleServer()
    await renderConsole()

    await selectEndpoint('创建接口')
    openBodyTab()
    fireEvent.click(screen.getByText('高亮预览'))

    expect(document.querySelector('.pm-json-preview')).toHaveTextContent('"name": "demo"')

    fireEvent.click(screen.getByText('编辑'))
    expect(bodyTextarea()).toBeInTheDocument()
  })
})

const HISTORY_ITEM = {
  id: 1,
  templateUri: 'Task-T/network-layer/x/v1',
  requestBody: { method: 'POST', path: '/api/create', headers: { 'X-A': '1' }, body: { name: 'old' } },
  responseBody: { status: 200, response: { status: 200, kind: 'json', body: { ok: true } } },
  latencyMs: 30,
  createdAt: '2026-01-02T03:04:05.678Z',
}

describe('PostmanConsole history', () => {
  const historyItem = {
    id: 1,
    templateUri: 'Task-T/network-layer/x/v1',
    requestBody: { method: 'POST', path: '/api/create', headers: { 'X-A': '1' }, body: { name: 'old' } },
    responseBody: { status: 200, response: { status: 200, kind: 'json', body: { ok: true } } },
    latencyMs: 30,
    createdAt: '2026-01-02T03:04:05.678Z',
  }

  async function openHistoryTab() {
    fireEvent.click(screen.getByRole('button', { name: /历史/ }))
    await act(async () => {})
  }

  it('renders history rows with method, path, status, latency and local time', async () => {
    consoleServer({ history: { items: [historyItem] } })
    await renderConsole()
    await openHistoryTab()

    expect(await screen.findByText('/api/create')).toBeInTheDocument()
    expect(screen.getByText('1')).toBeInTheDocument()
    expect(screen.getByText('30ms')).toBeInTheDocument()
    expect(screen.getByText('01-02 03:04:05')).toBeInTheDocument()
    expect(within(screen.getByText('/api/create').closest('.pm-hist-item')).getByText('200')).toBeInTheDocument()
  })

  it('explains an empty history', async () => {
    consoleServer()
    await renderConsole()
    await openHistoryTab()

    expect(screen.getByText('暂无请求记录；发送请求后会自动记录（最多 100 条）')).toBeInTheDocument()
  })

  it('opens a history entry, restores the request and shows the banner', async () => {
    consoleServer({ history: { items: [historyItem] } })
    await renderConsole()
    await openHistoryTab()

    fireEvent.click(await screen.findByText('/api/create'))

    expect(screen.getByText(/正在查看历史记录 #1/)).toBeInTheDocument()
    expect(methodSelect()).toHaveValue('POST')
    expect(pathInput()).toHaveValue('/api/create')

    openBodyTab()
    // 历史记录默认以高亮预览展示请求体，点「编辑」回到可编辑 textarea
    expect(document.querySelector('.pm-json-preview')).toHaveTextContent('"name": "old"')
    fireEvent.click(screen.getByText('编辑'))
    expect(bodyTextarea()).toHaveValue('{\n  "name": "old"\n}')

    fireEvent.click(screen.getByText('Headers'))
    expect(screen.getByDisplayValue('X-A')).toBeInTheDocument()

    expect(await screen.findByText('200 OK')).toBeInTheDocument()
  })

  it('closes the history banner', async () => {
    consoleServer({ history: { items: [historyItem] } })
    await renderConsole()
    await openHistoryTab()

    fireEvent.click(await screen.findByText('/api/create'))
    fireEvent.click(screen.getByText('关闭'))

    expect(screen.queryByText(/正在查看历史记录/)).toBeNull()
  })

  it('restores the request through extractRequest and labels the row with its rowLabel', async () => {
    consoleServer({
      history: {
        items: [{ ...historyItem, requestBody: { note: '入站记录', request: { message: { messageId: 'm-1' } } } }],
      },
    })
    const extractRequest = vi.fn((item) => ({
      method: 'POST',
      path: '/message:send',
      body: item.requestBody.request,
      endpointKey: 'create',
      rowLabel: item.requestBody.note,
    }))
    await renderConsole({ extractRequest })
    await openHistoryTab()

    expect(await screen.findByText('入站记录')).toBeInTheDocument()
    fireEvent.click(screen.getByText('入站记录'))

    expect(extractRequest).toHaveBeenCalled()
    expect(methodSelect()).toHaveValue('POST')
    expect(pathInput()).toHaveValue('/message:send')

    openBodyTab()
    expect(document.querySelector('.pm-json-preview')).toHaveTextContent('"messageId": "m-1"')
  })

  it('leaves the response panel empty for a history entry without a stored response', async () => {
    consoleServer({ history: { items: [{ ...historyItem, responseBody: undefined }] } })
    await renderConsole()
    await openHistoryTab()

    fireEvent.click(await screen.findByText('/api/create'))

    expect(screen.getByText('点击「发送」获取响应（快捷键 Ctrl+Enter）')).toBeInTheDocument()
  })

  it('maps a stored mock-agent response without the response wrapper (当前实现把 status 置为 null，展示为传输失败)', async () => {
    // 疑似产品问题：Mock Agent 入站记录没有 .response 包装时 status 取 null，
    // 响应头渲染成 "null 传输失败"（见交付报告"疑似产品问题"第 2 条）。此处锁定当前行为。
    consoleServer({
      history: { items: [{ ...historyItem, responseBody: { state: 'TASK_STATE_COMPLETED', message: 'done' } }] },
    })
    await renderConsole()
    await openHistoryTab()

    fireEvent.click(await screen.findByText('/api/create'))

    expect(screen.getByText(/null 传输失败/)).toBeInTheDocument()
    expect(responsePre()).toHaveTextContent('"message": "done"')
  })

  it('reports a history load failure and retries on window focus', async () => {
    let attempts = 0
    installServer((call) => {
      if (call.path === '/debug/api/v1/settings/service-urls') return response(TARGETS)
      if (call.path === HISTORY_URL) {
        attempts += 1
        return attempts === 1 ? response({ detail: 'backend restarting' }, 502) : response({ items: [] })
      }
      throw new Error(`unexpected request: ${call.path}`)
    })
    await renderConsole()
    await openHistoryTab()

    expect(await screen.findByText(/历史加载失败：backend restarting/)).toBeInTheDocument()

    fireEvent.focus(window)

    await waitFor(() => expect(screen.queryByText(/历史加载失败/)).toBeNull())
    expect(attempts).toBe(2)
  })

  it('reloads history from the refresh button', async () => {
    const { calls } = consoleServer({ history: { items: [historyItem] } })
    await renderConsole()
    await openHistoryTab()
    await screen.findByText('/api/create')
    const before = historyCalls(calls).length

    fireEvent.click(screen.getByText('↻ 刷新'))

    await waitFor(() => expect(historyCalls(calls).length).toBe(before + 1))
  })

  it('reloads history after a successful send', async () => {
    const { calls } = consoleServer()
    await renderConsole()

    fireEvent.click(sendButton())
    await screen.findByText('200 OK')

    await waitFor(() => expect(historyCalls(calls).length).toBe(2))
  })
})

describe('PostmanConsole request injection', () => {
  function Host({ initial }) {
    const [signal, setSignal] = useState(initial)
    return (
      <>
        <button onClick={() => setSignal({ token: Date.now(), body: { message: { messageId: 'injected' } } })}>注入</button>
        <button onClick={() => setSignal({ token: Date.now() + 1, body: null })}>注入空</button>
        <PostmanConsole
          feature="a2at"
          title="A2A-T SDK 调测"
          subtitle="请求注入"
          targetKey="mockAgent"
          targetLabel="mockAgent"
          endpoints={[ENDPOINTS[1], ENDPOINTS[0]]}
          injectSignal={signal}
        />
      </>
    )
  }

  it('fills the body from an injected request body and clears it for a null body', async () => {
    installServer((call) => {
      if (call.path === '/debug/api/v1/settings/service-urls') return response(TARGETS)
      if (call.path.startsWith('/debug/api/v1/history')) return response({ items: [] })
      throw new Error(`unexpected request: ${call.path}`)
    })
    render(<Host initial={{ token: 1, body: { message: { messageId: 'first' } } }} />)

    await waitFor(() => expect(bodyTextarea()).toHaveValue(JSON.stringify({ message: { messageId: 'first' } }, null, 2)))

    fireEvent.click(screen.getByText('注入'))
    await waitFor(() => expect(bodyTextarea()).toHaveValue(JSON.stringify({ message: { messageId: 'injected' } }, null, 2)))

    fireEvent.click(screen.getByText('注入空'))
    await waitFor(() => expect(bodyTextarea()).toHaveValue(''))
  })
})
