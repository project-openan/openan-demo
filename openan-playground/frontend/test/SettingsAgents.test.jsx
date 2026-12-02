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

// 保护的行为：Mock Agent 实例列表（状态/LLM/工作流/数据集关联列）、管理员批量选择与
// 启动停止、日志/卡片/关联详情弹窗、5s 轮询，以及关联数据集对浏览器的筛选与分页。
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../src/i18n/index.js'
import { setToken } from '../src/api.js'
import SettingsAgentsPage from '../src/pages/SettingsAgents.jsx'
import { installFetchRoutes, jsonResponse, textResponse } from './helpers/http.js'

const INSTANCES = [
  {
    id: 'inst-1',
    name: 'Mock A',
    description: 'first instance',
    endpoint: 'http://127.0.0.1:9001',
    workDir: '/opt/mock-a',
    healthy: true,
    running: true,
    agentId: 12,
    llm: { enabled: true, model: 'gpt-x', baseUrl: 'http://llm.local' },
    workflow: { enabled: true, workflowId: 'wf-1' },
  },
  {
    id: 'inst-2',
    name: 'Mock B',
    description: 'second instance',
    endpoint: 'http://127.0.0.1:9002',
    workDir: '/opt/mock-b',
    healthy: false,
    running: false,
    llm: { enabled: false },
  },
  {
    id: 'inst-3',
    name: 'Mock C',
    description: 'third instance',
    endpoint: 'http://127.0.0.1:9003',
    workDir: '/opt/mock-c',
    healthy: false,
    running: true,
    llm: { enabled: false },
  },
]

const ASSOCIATIONS = [
  {
    instanceId: 'inst-1',
    name: 'Mock A',
    port: 9001,
    agentRowId: 3,
    agentEnabled: true,
    scoped: true,
    templateCount: 1,
    pairCounts: { seed: 2, expanded: 3 },
    templates: [{ templateUri: 'Task-T/a/v1', seed: 2, expanded: 3 }],
  },
  { instanceId: 'inst-2', name: 'Mock B', scoped: false, pairCounts: { seed: 0, expanded: 0 }, templates: [] },
]

const PAIRS = [
  {
    pairId: 'pair-1',
    protocol: 'Task-T',
    scenario: 'fault handling',
    requestPromptPreview: 'please handle',
    requestPrompt: 'please handle this fault',
    responseText: 'handled',
    responseArtifactName: 'artifact-1',
    source: 'seed',
  },
  {
    pairId: 'pair-2',
    protocol: 'Notification-T',
    scenario: 'subscribe',
    requestPromptPreview: 'subscribe',
    requestPrompt: 'subscribe events',
    responseText: 'subscribed',
    responseArtifactName: 'artifact-2',
  },
]

function adminToken(role = 'admin') {
  setToken(`h.${Buffer.from(JSON.stringify({ sub: 'alice', role })).toString('base64url')}.s`)
}

function routes(extra = []) {
  return [
    { method: 'GET', match: '/api/v1/console/datasets/agent-associations', reply: jsonResponse({ associations: ASSOCIATIONS }) },
    ...extra,
    {
      method: 'GET',
      match: '/api/v1/mock-instances',
      reply: jsonResponse({ instances: INSTANCES, definePath: '/etc/mock_agent_define.json' }),
    },
  ]
}

function renderPage() {
  return render(
    <MemoryRouter>
      <SettingsAgentsPage />
    </MemoryRouter>,
  )
}

async function flush() {
  await act(async () => {
    for (let i = 0; i < 8; i += 1) await Promise.resolve()
  })
}

function rowByName(name) {
  return screen.getByText(name).closest('tr')
}

beforeEach(() => {
  localStorage.clear()
})

describe('实例列表', () => {
  it('渲染实例的端点/工作目录/状态/LLM/工作流与定义文件路径', async () => {
    installFetchRoutes(routes())
    const { container } = renderPage()

    expect(await screen.findByText('Mock A')).toBeInTheDocument()
    const first = rowByName('Mock A')
    expect(within(first).getByText('inst-1')).toBeInTheDocument()
    expect(within(first).getByText('http://127.0.0.1:9001')).toBeInTheDocument()
    expect(within(first).getByText('/opt/mock-a')).toBeInTheDocument()
    expect(within(first).getByText('first instance')).toBeInTheDocument()
    expect(within(first).getByText(i18n.t('settingsAgents.statusRunning'))).toHaveClass('success')
    expect(within(first).getByText('Agent#12')).toBeInTheDocument()
    expect(within(first).getByText('gpt-x', { exact: false })).toBeInTheDocument()
    expect(first.textContent).toContain('http://llm.local')
    expect(within(first).getByText(i18n.t('settingsAgents.workflowMode', { id: 'wf-1' }))).toBeInTheDocument()

    const second = rowByName('Mock B')
    expect(within(second).getByText(i18n.t('settingsAgents.statusStopped'))).toHaveClass('neutral')
    expect(within(second).getByText(i18n.t('settingsAgents.datasetMode'))).toBeInTheDocument()

    const third = rowByName('Mock C')
    expect(within(third).getByText(i18n.t('settingsAgents.statusAbnormal'))).toHaveClass('danger')

    expect(container.textContent).toContain('/etc/mock_agent_define.json')
  })

  it('数据集关联列展示种子/扩展条数与范围摘要，无关联时显示占位', async () => {
    installFetchRoutes(routes())
    renderPage()

    const first = await screen.findByText('Mock A').then(() => rowByName('Mock A'))
    const assocCell = first.querySelectorAll('td')[6]
    expect(assocCell.textContent).toContain(i18n.t('settingsAgents.seedBadge', { n: 2 }))
    expect(assocCell.textContent).toContain(i18n.t('settingsAgents.expandedBadge', { n: 3 }))
    expect(assocCell.textContent).toContain(i18n.t('settingsAgents.tplSummary', { tplCount: 1, pairTotal: 5 }))
    expect(within(assocCell).getByRole('button', { name: i18n.t('settingsAgents.details') })).toBeInTheDocument()

    const second = rowByName('Mock B')
    expect(second.querySelectorAll('td')[6].textContent).toContain(i18n.t('settingsAgents.unscoped'))

    const third = rowByName('Mock C')
    expect(third.querySelectorAll('td')[6].textContent).toBe('…')
  })

  it('加载失败与空列表都有明确提示', async () => {
    installFetchRoutes([
      { method: 'GET', match: '/api/v1/console/datasets/agent-associations', reply: jsonResponse({ associations: [] }) },
      { method: 'GET', match: '/api/v1/mock-instances', reply: jsonResponse({ detail: 'instances down' }, 500) },
    ])
    const { container } = renderPage()

    await waitFor(() => expect(container.textContent).toContain('instances down'))
    expect(container.textContent).toContain(i18n.t('settingsAgents.noInstances'))
    // 定义文件路径回落到默认值
    expect(container.textContent).toContain('config/mock_agent_define.json')
  })

  it('每 5 秒轮询一次实例列表', async () => {
    vi.useFakeTimers()
    const http = installFetchRoutes(
      routes([{ method: 'GET', match: '/api/v1/mock-instances', reply: jsonResponse({ instances: INSTANCES }) }]),
    )
    renderPage()
    await flush()

    expect(http.find('GET', '/api/v1/mock-instances')).toHaveLength(1)

    await act(async () => {
      vi.advanceTimersByTime(5000)
    })
    await flush()
    expect(http.find('GET', '/api/v1/mock-instances')).toHaveLength(2)
  })
})

describe('批量选择与管理员操作', () => {
  it('管理员可勾选单行/全选并部署到 ODA', async () => {
    adminToken()
    installFetchRoutes(
      routes([
        { method: 'GET', match: '/api/v1/console/oda/config', reply: jsonResponse({ config: {}, hasToken: false }) },
        { method: 'GET', match: '/api/v1/console/oda/agents', reply: jsonResponse({ agents: [] }) },
      ]),
    )
    renderPage()
    await screen.findByText('Mock A')

    const deployButton = screen.getByRole('button', { name: i18n.t('settingsAgents.deployToOda') })
    expect(deployButton).toBeDisabled()
    expect(screen.getByText(i18n.t('settingsAgents.deployHint'))).toBeInTheDocument()

    const rowCheckbox = within(rowByName('Mock A')).getAllByRole('checkbox')[0]
    fireEvent.click(rowCheckbox)
    expect(deployButton).toBeEnabled()
    expect(screen.getByText(i18n.t('settingsAgents.selectedCount', { selected: 1, total: 3 }))).toBeInTheDocument()
    expect(screen.queryByText(i18n.t('settingsAgents.deployHint'))).not.toBeInTheDocument()

    const selectAll = screen.getByRole('checkbox', { name: i18n.t('settingsAgents.selectAllAria') })
    fireEvent.click(selectAll)
    expect(screen.getByText(i18n.t('settingsAgents.selectedCount', { selected: 3, total: 3 }))).toBeInTheDocument()
    expect(selectAll).toBeChecked()

    fireEvent.click(selectAll)
    expect(screen.getByText(i18n.t('settingsAgents.selectedCount', { selected: 0, total: 3 }))).toBeInTheDocument()

    fireEvent.click(rowCheckbox)
    fireEvent.click(deployButton)

    expect(await screen.findByText(i18n.t('oda.title'))).toBeInTheDocument()
  })

  it('非管理员看不到启动/停止与部署入口', async () => {
    adminToken('viewer')
    installFetchRoutes(routes())
    renderPage()
    await screen.findByText('Mock A')

    expect(screen.queryByRole('button', { name: i18n.t('settingsAgents.deployToOda') })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: i18n.t('settingsAgents.start') })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: i18n.t('settingsAgents.stop') })).not.toBeInTheDocument()
  })

  it('管理员对停止的实例执行启动，按实例与方法记录忙碌态', async () => {
    adminToken()
    let resolveStart
    const http = installFetchRoutes(
      routes([
        {
          method: 'POST',
          match: '/api/v1/mock-instances/inst-2/start',
          reply: () => new Promise((resolve) => { resolveStart = () => resolve(jsonResponse({ ok: true })) }),
        },
      ]),
    )
    renderPage()
    await screen.findByText('Mock A')

    const second = rowByName('Mock B')
    expect(within(second).getByRole('button', { name: i18n.t('settingsAgents.start') })).toBeInTheDocument()

    fireEvent.click(within(second).getByRole('button', { name: i18n.t('settingsAgents.start') }))
    expect(await within(second).findByRole('button', { name: i18n.t('settingsAgents.starting') })).toBeDisabled()

    await act(async () => {
      resolveStart()
    })
    await waitFor(() => expect(http.find('POST', '/api/v1/mock-instances/inst-2/start')).toHaveLength(1))
    await waitFor(() => expect(within(second).getByRole('button', { name: i18n.t('settingsAgents.start') })).toBeEnabled())
  })

  it('停止运行中的实例，动作失败时提示错误', async () => {
    adminToken()
    let mode = 'ok'
    installFetchRoutes(
      routes([
        { method: 'POST', match: '/api/v1/mock-instances/inst-1/stop', reply: () => (mode === 'ok' ? jsonResponse({ ok: true }) : jsonResponse({ detail: 'stop failed' }, 500)) },
      ]),
    )
    const { container } = renderPage()
    await screen.findByText('Mock A')

    fireEvent.click(within(rowByName('Mock A')).getByRole('button', { name: i18n.t('settingsAgents.stop') }))
    await waitFor(() => expect(container.textContent).not.toContain('stop failed'))

    mode = 'fail'
    fireEvent.click(within(rowByName('Mock A')).getByRole('button', { name: i18n.t('settingsAgents.stop') }))
    await waitFor(() => expect(container.textContent).toContain('stop failed'))
  })
})

describe('实例日志与卡片弹窗', () => {
  it('日志弹窗展示后端文本，空文本落到占位文案', async () => {
    adminToken()
    let text = 'line one\nline two'
    installFetchRoutes(
      routes([
        {
          method: 'GET',
          match: '/api/v1/mock-instances/inst-1/logs',
          reply: () => textResponse(text),
        },
      ]),
    )
    const { container } = renderPage()
    await screen.findByText('Mock A')

    fireEvent.click(within(rowByName('Mock A')).getByRole('button', { name: i18n.t('settingsAgents.logsBtn') }))

    await waitFor(() => expect(container.querySelector('.modal-body pre')).toHaveTextContent('line one'))
    expect(screen.getByText(i18n.t('settingsAgents.instanceLogsTitle', { name: 'Mock A' }))).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '✕' }))
    expect(container.querySelector('.modal-overlay')).not.toBeInTheDocument()

    text = ''
    fireEvent.click(within(rowByName('Mock A')).getByRole('button', { name: i18n.t('settingsAgents.logsBtn') }))
    await waitFor(() => expect(container.querySelector('.modal-body pre')).toHaveTextContent(i18n.t('settingsAgents.noLogs')))
  })

  it('日志加载失败与卡片加载成功/失败分别展示', async () => {
    adminToken()
    installFetchRoutes(
      routes([
        { method: 'GET', match: '/api/v1/mock-instances/inst-1/logs', reply: jsonResponse({ detail: 'logs down' }, 500) },
        { method: 'GET', match: '/api/v1/mock-instances/inst-1/card', reply: jsonResponse({ name: 'Mock A card', skills: [] }) },
        { method: 'GET', match: '/api/v1/mock-instances/inst-2/card', reply: jsonResponse({ detail: 'card down' }, 500) },
      ]),
    )
    const { container } = renderPage()
    await screen.findByText('Mock A')

    fireEvent.click(within(rowByName('Mock A')).getByRole('button', { name: i18n.t('settingsAgents.logsBtn') }))
    await waitFor(() =>
      expect(container.querySelector('.modal-body')).toHaveTextContent(
        i18n.t('settingsAgents.logsLoadFailed', { message: 'logs down' }),
      ),
    )
    fireEvent.click(screen.getByRole('button', { name: '✕' }))

    fireEvent.click(within(rowByName('Mock A')).getByRole('button', { name: i18n.t('settingsAgents.cardBtn') }))
    await waitFor(() => expect(container.querySelector('.modal-body pre')).toHaveTextContent('Mock A card'))
    fireEvent.click(screen.getByRole('button', { name: '✕' }))

    fireEvent.click(within(rowByName('Mock B')).getByRole('button', { name: i18n.t('settingsAgents.cardBtn') }))
    await waitFor(() => expect(container.querySelector('.modal-body')).toHaveTextContent('card down'))
  })

  it('点击遮罩关闭弹窗，点击弹窗内容不关闭', async () => {
    adminToken()
    installFetchRoutes(routes())
    const { container } = renderPage()
    await screen.findByText('Mock A')

    fireEvent.click(within(rowByName('Mock A')).getByRole('button', { name: i18n.t('settingsAgents.logsBtn') }))
    await waitFor(() => expect(container.querySelector('.modal-dialog')).toBeInTheDocument())

    fireEvent.click(container.querySelector('.modal-dialog'))
    expect(container.querySelector('.modal-overlay')).toBeInTheDocument()

    fireEvent.click(container.querySelector('.modal-overlay'))
    expect(container.querySelector('.modal-overlay')).not.toBeInTheDocument()
  })
})

describe('数据集关联详情', () => {
  it('展示范围/总数/Agent 行与模板明细，并内嵌请求对浏览器', async () => {
    adminToken()
    installFetchRoutes(
      routes([
        {
          method: 'GET',
          match: '/api/v1/console/datasets/expanded/pairs',
          reply: jsonResponse({ total: 2, pageSize: 20, items: PAIRS }),
        },
      ]),
    )
    const { container } = renderPage()
    await screen.findByText('Mock A')

    fireEvent.click(within(rowByName('Mock A')).getByRole('button', { name: i18n.t('settingsAgents.details') }))

    await waitFor(() => expect(container.querySelector('.modal-body')).toHaveTextContent(i18n.t('settingsAgents.assocScopeDesc')))
    expect(container.querySelector('.modal-body').textContent).toContain(i18n.t('settingsAgents.seedTotal', { n: 2 }))
    expect(container.querySelector('.modal-body').textContent).toContain(i18n.t('settingsAgents.expandedTotal', { n: 3 }))
    expect(container.querySelector('.modal-body').textContent).toContain('Agent#3')
    expect(container.querySelector('.modal-body table').textContent).toContain('Task-T/a/v1')
    expect(container.querySelector('.modal-body table').textContent).toContain(i18n.t('settingsAgents.pairCount', { n: 5 }))
    expect(screen.getByText(i18n.t('settingsAgents.pairBrowserTitle'))).toBeInTheDocument()

    await waitFor(() => expect(container.textContent).toContain('fault handling'))
  })

  it('未限定范围的关联显示全量徽标与空模板提示', async () => {
    adminToken()
    installFetchRoutes(routes())
    const { container } = renderPage()
    await screen.findByText('Mock A')

    fireEvent.click(within(rowByName('Mock B')).getByRole('button', { name: i18n.t('settingsAgents.details') }))

    await waitFor(() => expect(container.querySelector('.modal-body')).toHaveTextContent(i18n.t('settingsAgents.unscopedFull')))
    expect(container.textContent).toContain(i18n.t('settingsAgents.noAssocTemplates'))
    // 没有 agentRowId 时请求对浏览器给出未启动提示
    expect(container.textContent).toContain(i18n.t('settingsAgents.notStartedHint'))
  })

  it('带 agentRowId 的关联启用请求对浏览器：数据集/模板/关键词筛选、分页、展开与复制', async () => {
    adminToken()
    const http = installFetchRoutes(
      routes([
        {
          method: 'GET',
          match: '/api/v1/console/datasets/',
          reply: (request) => jsonResponse({ total: 2, pageSize: 20, items: PAIRS }),
        },
      ]),
    )
    const { container } = renderPage()
    await screen.findByText('Mock A')

    fireEvent.click(within(rowByName('Mock A')).getByRole('button', { name: i18n.t('settingsAgents.details') }))
    await waitFor(() => expect(container.textContent).toContain('fault handling'))

    const pairUrl = () => http.find('GET', '/console/datasets/').at(-1).url
    expect(pairUrl()).toContain('/pairs?')
    expect(pairUrl()).toContain('agentId=3')
    expect(pairUrl()).toContain('page=1')
    expect(pairUrl()).toContain('pageSize=20')

    // 数据集切换
    const dsSelect = [...container.querySelectorAll('select')].find((el) => [...el.options].some((o) => o.value === 'expanded'))
    fireEvent.change(dsSelect, { target: { value: 'seed' } })
    await waitFor(() => expect(pairUrl()).toContain('/datasets/seed/pairs'))

    // 模板筛选
    const tplSelect = [...container.querySelectorAll('select')].find((el) => [...el.options].some((o) => o.value === 'Task-T/a/v1'))
    fireEvent.change(tplSelect, { target: { value: 'Task-T/a/v1' } })
    await waitFor(() => expect(pairUrl()).toContain('templateUri=Task-T%2Fa%2Fv1'))

    // 关键词搜索
    const keyword = screen.getByPlaceholderText(i18n.t('settingsAgents.searchPlaceholder'))
    fireEvent.change(keyword, { target: { value: 'fault' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('common.search') }))
    await waitFor(() => expect(pairUrl()).toContain('q=fault'))

    // 总条数徽标
    expect(container.textContent).toContain(i18n.t('settingsAgents.pairCount', { n: 2 }))

    // 展开请求对并复制
    fireEvent.click(container.querySelector('.pair-card-header'))
    await waitFor(() => expect(container.textContent).toContain('please handle this fault'))
    expect(container.textContent).toContain('handled')
    expect(container.textContent).toContain(i18n.t('settingsAgents.sourceLabel') + 'seed')

    const copyButton = screen.getByRole('button', { name: i18n.t('settingsAgents.copy') })
    fireEvent.click(copyButton)
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('please handle this fault')

    fireEvent.click(container.querySelector('.pair-card-header'))
    expect(container.textContent).not.toContain('please handle this fault')
  })

  it('请求对浏览器支持翻页', async () => {
    adminToken()
    const http = installFetchRoutes(
      routes([
        {
          method: 'GET',
          match: '/api/v1/console/datasets/',
          reply: () => jsonResponse({ total: 45, pageSize: 20, items: [] }),
        },
      ]),
    )
    const { container } = renderPage()
    await screen.findByText('Mock A')

    fireEvent.click(within(rowByName('Mock A')).getByRole('button', { name: i18n.t('settingsAgents.details') }))
    const pairUrl = () => http.find('GET', '/console/datasets/').at(-1).url

    await waitFor(() => expect(pairUrl()).toContain('page=1'))
    expect(container.textContent).toContain(i18n.t('settingsAgents.pageInfo', { page: 1, totalPages: 3 }))
    expect(screen.getByRole('button', { name: i18n.t('settingsAgents.prevPage') })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: i18n.t('settingsAgents.nextPage') }))
    await waitFor(() => expect(pairUrl()).toContain('page=2'))
    expect(screen.getByRole('button', { name: i18n.t('settingsAgents.prevPage') })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: i18n.t('settingsAgents.prevPage') }))
    await waitFor(() => expect(pairUrl()).toContain('page=1'))
  })

  it('请求对浏览器的加载失败与空态', async () => {
    adminToken()
    let mode = 'empty'
    installFetchRoutes(
      routes([
        {
          method: 'GET',
          match: '/api/v1/console/datasets/',
          reply: () =>
            mode === 'error'
              ? jsonResponse({ detail: 'pairs down' }, 500)
              : jsonResponse({ total: 0, pageSize: 20, items: [] }),
        },
      ]),
    )
    const { container } = renderPage()
    await screen.findByText('Mock A')

    fireEvent.click(within(rowByName('Mock A')).getByRole('button', { name: i18n.t('settingsAgents.details') }))

    await waitFor(() => expect(container.textContent).toContain(i18n.t('settingsAgents.noMatchingPairs')))
    expect(screen.getByRole('button', { name: i18n.t('settingsAgents.prevPage') })).toBeDisabled()
    expect(screen.getByRole('button', { name: i18n.t('settingsAgents.nextPage') })).toBeDisabled()

    mode = 'error'
    fireEvent.change(screen.getByPlaceholderText(i18n.t('settingsAgents.searchPlaceholder')), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('common.search') }))
    await waitFor(() => expect(container.textContent).toContain('pairs down'))
  })
})
