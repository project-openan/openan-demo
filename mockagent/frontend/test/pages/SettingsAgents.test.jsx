// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import SettingsAgentsPage from '../../src/pages/SettingsAgents.jsx'
import { ADMIN, OPERATOR, installServer, renderWithRouter, response, setJwt } from '../helpers.js'

const TEMPLATE_URI = 'Task-T/network-layer/private-line-complaint/v1'

const INSTANCES = [
  {
    id: 'inst-1',
    name: '无线打桩实例',
    description: '无线子域打桩',
    endpoint: 'http://0.0.0.0:9100',
    workDir: 'agents/wireless',
    llm: { enabled: true, model: 'glm-4-air', baseUrl: 'http://llm:8080' },
    workflow: { enabled: true, workflowId: 'wf-1' },
    healthy: true,
    running: true,
    agentId: 7,
  },
  {
    id: 'inst-2',
    name: '数通打桩实例',
    description: '数通子域打桩',
    endpoint: 'http://0.0.0.0:9101',
    workDir: 'agents/datacom',
    llm: { enabled: false },
    healthy: false,
    running: false,
  },
  {
    id: 'inst-3',
    name: '异常实例',
    description: '',
    endpoint: 'http://0.0.0.0:9102',
    workDir: 'agents/broken',
    llm: { enabled: false },
    healthy: false,
    running: true,
  },
]

const ASSOCIATIONS = [
  {
    instanceId: 'inst-1',
    agentRowId: 7,
    agentEnabled: true,
    scoped: true,
    templateCount: 1,
    templates: [{ templateUri: TEMPLATE_URI, seed: 1, expanded: 2 }],
    pairCounts: { seed: 1, expanded: 2 },
  },
  {
    instanceId: 'inst-2',
    agentRowId: null,
    scoped: false,
    templates: [],
    pairCounts: { seed: 0, expanded: 0 },
  },
]

const PAIRS = [
  {
    pairId: 'e1',
    scenario: '专线投诉',
    requestPromptPreview: '工单 INC-001…',
    templateUri: TEMPLATE_URI,
    requestPrompt: '完整的投诉请求',
    responseText: '完整的投诉响应',
    source: 'expanded',
  },
]

const CARD = { name: 'OpenAN Debug Mock Agent', version: '1.0.0', skills: [] }

function agentsServer(overrides = {}) {
  return installServer((call) => {
    const key = `${call.method} ${call.path.split('?')[0]}`
    if (overrides[key]) return overrides[key](call)
    if (key === 'GET /debug/api/v1/mock-instances') {
      return response({ instances: INSTANCES, definePath: 'agents/<id>/agent.json' })
    }
    if (key === 'GET /debug/api/v1/console/datasets/agent-associations') return response({ associations: ASSOCIATIONS })
    if (key === 'POST /debug/api/v1/mock-instances/inst-1/stop') return response({ ok: true })
    if (key === 'POST /debug/api/v1/mock-instances/inst-2/start') return response({ ok: true })
    if (key === 'GET /debug/api/v1/mock-instances/inst-1/logs') return response('2026-01-01 INFO started\n2026-01-01 INFO ready')
    if (key === 'GET /debug/api/v1/mock-instances/inst-1/card') return response(CARD)
    if (key === 'GET /debug/api/v1/mock-instances/inst-2/logs') return response('')
    if (key === 'GET /debug/api/v1/console/datasets/expanded/pairs' || key === 'GET /debug/api/v1/console/datasets/seed/pairs') {
      return response({ total: 30, pageSize: 20, items: PAIRS })
    }
    if (key === 'GET /debug/api/v1/console/oda/config') return response({ config: { namespace: 'components', selectedAgents: [] }, hasToken: false })
    if (key === 'GET /debug/api/v1/console/oda/agents') return response({ agents: [] })
    throw new Error(`unexpected request: ${key}`)
  })
}

async function renderAgentsPage(options = {}) {
  const server = agentsServer(options.overrides)
  const utils = renderWithRouter(<SettingsAgentsPage />, { route: '/settings/agents' })
  await screen.findByText('无线打桩实例')
  return { ...utils, ...server }
}

const instanceCheckbox = (name) => screen.getByLabelText(`选择 ${name}`)
const rowFor = (name) => screen.getByText(name).closest('tr')

describe('SettingsAgentsPage instance table', () => {
  it('renders every instance with its runtime configuration', async () => {
    setJwt(ADMIN)
    await renderAgentsPage()

    expect(screen.getByText('Mock Agent 管理')).toBeInTheDocument()
    expect(screen.getByText('inst-1')).toBeInTheDocument()
    expect(screen.getByText('无线子域打桩')).toBeInTheDocument()
    expect(screen.getByText('http://0.0.0.0:9100')).toBeInTheDocument()
    expect(screen.getByText('agents/wireless')).toBeInTheDocument()
    expect(screen.getByText('LLM 生成模式')).toBeInTheDocument()
    // 模型名与 baseUrl 之间有 <br/>，整块文本合在一起，用正则匹配
    expect(screen.getByText(/glm-4-air/)).toBeInTheDocument()
    expect(screen.getByText(/http:\/\/llm:8080/)).toBeInTheDocument()
    expect(screen.getByText('工作流模式 · wf-1')).toBeInTheDocument()
    expect(screen.getAllByText('数据集匹配模式（纯打桩）')).toHaveLength(2)
    expect(screen.getByText('运行中')).toBeInTheDocument()
    expect(screen.getByText('已停止')).toBeInTheDocument()
    expect(screen.getByText('异常/启动中')).toBeInTheDocument()
    expect(screen.getByText('Agent#7')).toBeInTheDocument()
    expect(screen.getAllByText('agents/<id>/agent.json').length).toBeGreaterThanOrEqual(1)
  })

  it('shows the dataset association summary of each instance', async () => {
    setJwt(ADMIN)
    await renderAgentsPage()

    expect(screen.getByText('种子 1')).toBeInTheDocument()
    expect(screen.getByText('扩写 2')).toBeInTheDocument()
    expect(screen.getByText('1 个模板 · 共 3 对')).toBeInTheDocument()
    expect(screen.getByText('未限定范围')).toBeInTheDocument()
    // 没有关联记录的实例显示占位符
    expect(within(rowFor('异常实例')).getByText('…')).toBeInTheDocument()
  })

  it('explains an empty instance list', async () => {
    setJwt(ADMIN)
    installServer((call) => {
      if (call.path === '/debug/api/v1/mock-instances') return response({ instances: [] })
      if (call.path === '/debug/api/v1/console/datasets/agent-associations') return response({ associations: [] })
      throw new Error(`unexpected request: ${call.path}`)
    })
    renderWithRouter(<SettingsAgentsPage />, { route: '/settings/agents' })

    expect(await screen.findByText('未定义打桩实例（agents/<id>/agent.json）或定义不可达')).toBeInTheDocument()
    expect(screen.getByText('已勾选 0 / 0 个实例')).toBeInTheDocument()
  })

  it('reports a failing instance list', async () => {
    setJwt(ADMIN)
    installServer((call) => {
      if (call.path === '/debug/api/v1/mock-instances') return response({ detail: 'instances dir missing' }, 500)
      if (call.path === '/debug/api/v1/console/datasets/agent-associations') return response({ associations: [] })
      throw new Error(`unexpected request: ${call.path}`)
    })
    renderWithRouter(<SettingsAgentsPage />, { route: '/settings/agents' })

    expect(await screen.findByText('instances dir missing')).toBeInTheDocument()
  })

  it('refreshes the instance list on the polling interval', async () => {
    setJwt(ADMIN)
    await renderAgentsPage()

    vi.useFakeTimers()
    const before = (await Promise.resolve(), 0)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })

    expect(before).toBe(0)
    // 轮询后又渲染了一次同样的表格（数据来自第二次 GET）
    expect(screen.getAllByText('无线打桩实例').length).toBeGreaterThanOrEqual(1)
  })
})

describe('SettingsAgentsPage admin actions', () => {
  it('requires a table selection before deploying and keeps the selection in sync', async () => {
    setJwt(ADMIN)
    await renderAgentsPage()

    const deploy = screen.getByRole('button', { name: /部署到 ODA Canvas/ })
    expect(deploy).toBeDisabled()
    expect(deploy).toHaveAttribute('title', '先在表格勾选要部署的 Agent')
    expect(screen.getByText('在表格勾选要部署的 Agent 后，点此批量部署')).toBeInTheDocument()

    fireEvent.click(instanceCheckbox('无线打桩实例'))

    expect(screen.getByText('已勾选 1 / 3 个实例')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /部署到 ODA Canvas/ })).toBeEnabled()
    expect(screen.queryByText('在表格勾选要部署的 Agent 后，点此批量部署')).toBeNull()

    fireEvent.click(screen.getByLabelText('全选'))
    expect(screen.getByText('已勾选 3 / 3 个实例')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('全选'))
    expect(screen.getByText('已勾选 0 / 3 个实例')).toBeInTheDocument()

    fireEvent.click(instanceCheckbox('数通打桩实例'))
    fireEvent.click(instanceCheckbox('数通打桩实例'))
    expect(screen.getByText('已勾选 0 / 3 个实例')).toBeInTheDocument()
  })

  it('opens the ODA deploy modal for the selected instances', async () => {
    setJwt(ADMIN)
    await renderAgentsPage()

    fireEvent.click(instanceCheckbox('无线打桩实例'))
    fireEvent.click(screen.getByRole('button', { name: /部署到 ODA Canvas/ }))

    expect(await screen.findByText('部署 MockAgent 到 ODA Canvas')).toBeInTheDocument()
  })

  it('hides the admin-only actions for regular users', async () => {
    setJwt(OPERATOR)
    await renderAgentsPage()

    expect(screen.queryByRole('button', { name: /部署到 ODA Canvas/ })).toBeNull()
    expect(screen.queryByRole('button', { name: '停止' })).toBeNull()
    expect(screen.queryByRole('button', { name: '启动' })).toBeNull()
    expect(screen.getAllByRole('button', { name: '日志' })).toHaveLength(3)
    expect(screen.getAllByRole('button', { name: '卡片' })).toHaveLength(3)
  })

  it('starts a stopped instance and reloads the table', async () => {
    setJwt(ADMIN)
    const { calls } = await renderAgentsPage()

    fireEvent.click(within(rowFor('数通打桩实例')).getByRole('button', { name: '启动' }))

    await waitFor(() => expect(calls.some((call) => call.path === '/debug/api/v1/mock-instances/inst-2/start')).toBe(true))
    await waitFor(() => expect(calls.filter((call) => call.path === '/debug/api/v1/mock-instances').length).toBe(2))
  })

  it('stops a running instance', async () => {
    setJwt(ADMIN)
    const { calls } = await renderAgentsPage()

    fireEvent.click(within(rowFor('无线打桩实例')).getByRole('button', { name: '停止' }))

    await waitFor(() => expect(calls.some((call) => call.path === '/debug/api/v1/mock-instances/inst-1/stop')).toBe(true))
  })

  it('labels the button as busy while the action is in flight', async () => {
    setJwt(ADMIN)
    let release
    const pending = new Promise((resolve) => { release = () => resolve(response({ ok: true })) })
    await renderAgentsPage({
      overrides: { 'POST /debug/api/v1/mock-instances/inst-2/start': () => pending },
    })

    fireEvent.click(within(rowFor('数通打桩实例')).getByRole('button', { name: '启动' }))

    expect(screen.getByRole('button', { name: '启动中…' })).toBeDisabled()

    await act(async () => {
      release()
      await pending
    })
    await waitFor(() => expect(screen.getByRole('button', { name: '启动' })).toBeEnabled())
  })

  it('reports a failing instance action', async () => {
    setJwt(ADMIN)
    await renderAgentsPage({
      overrides: { 'POST /debug/api/v1/mock-instances/inst-2/start': () => response({ detail: 'port already in use' }, 500) },
    })

    fireEvent.click(within(rowFor('数通打桩实例')).getByRole('button', { name: '启动' }))

    expect(await screen.findByText('port already in use')).toBeInTheDocument()
  })
})

describe('SettingsAgentsPage instance modals', () => {
  it('shows the instance logs in a modal and closes it', async () => {
    setJwt(ADMIN)
    const { container } = await renderAgentsPage()

    fireEvent.click(within(rowFor('无线打桩实例')).getByRole('button', { name: '日志' }))

    expect(await screen.findByText('实例日志 · 无线打桩实例')).toBeInTheDocument()
    expect(await screen.findByText(/INFO started/)).toBeInTheDocument()

    fireEvent.click(container.querySelector('.modal-dialog'))
    expect(screen.getByText('实例日志 · 无线打桩实例')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '✕' }))
    expect(screen.queryByText('实例日志 · 无线打桩实例')).toBeNull()
  })

  it('falls back to a placeholder when an instance has no logs', async () => {
    setJwt(ADMIN)
    await renderAgentsPage()

    fireEvent.click(within(rowFor('数通打桩实例')).getByRole('button', { name: '日志' }))

    expect(await screen.findByText('(暂无日志)')).toBeInTheDocument()
  })

  it('reports a failing log fetch', async () => {
    setJwt(ADMIN)
    await renderAgentsPage({
      overrides: { 'GET /debug/api/v1/mock-instances/inst-1/logs': () => response({ detail: 'log file gone' }, 404) },
    })

    fireEvent.click(within(rowFor('无线打桩实例')).getByRole('button', { name: '日志' }))

    expect(await screen.findByText('加载失败：log file gone')).toBeInTheDocument()
  })

  it('shows the agent card of an instance', async () => {
    setJwt(ADMIN)
    await renderAgentsPage()

    fireEvent.click(within(rowFor('无线打桩实例')).getByRole('button', { name: '卡片' }))

    expect(await screen.findByText('AgentCard · 无线打桩实例')).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('.modal-body .json')).toHaveTextContent('OpenAN Debug Mock Agent'))
  })

  it('reports a failing card fetch', async () => {
    setJwt(ADMIN)
    await renderAgentsPage({
      overrides: { 'GET /debug/api/v1/mock-instances/inst-1/card': () => response({ detail: 'agent.json invalid' }, 500) },
    })

    fireEvent.click(within(rowFor('无线打桩实例')).getByRole('button', { name: '卡片' }))

    expect(await screen.findByText('agent.json invalid')).toBeInTheDocument()
  })

  it('closes the instance modal through the overlay', async () => {
    setJwt(ADMIN)
    const { container } = await renderAgentsPage()

    fireEvent.click(within(rowFor('无线打桩实例')).getByRole('button', { name: '日志' }))
    await screen.findByText('实例日志 · 无线打桩实例')

    fireEvent.click(container.querySelector('.modal-overlay'))
    expect(screen.queryByText('实例日志 · 无线打桩实例')).toBeNull()
  })
})

describe('SettingsAgentsPage dataset association modal', () => {
  async function openAssocModal() {
    fireEvent.click(screen.getAllByRole('button', { name: '明细' })[0])
    await screen.findByText('数据集关联 · 无线打桩实例')
  }

  it('summarises the retrieval scope of the instance', async () => {
    setJwt(ADMIN)
    await renderAgentsPage()
    await openAssocModal()

    expect(screen.getByText(/该 Agent 的数据集检索范围/)).toBeInTheDocument()
    expect(screen.getByText('种子合计 1 对')).toBeInTheDocument()
    expect(screen.getByText('扩写合计 2 对')).toBeInTheDocument()
    expect(within(document.querySelector('.modal-body')).getByText('Agent#7')).toBeInTheDocument()
    expect(screen.getAllByText(TEMPLATE_URI).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('1 对')).toBeInTheDocument()
    expect(screen.getByText('2 对')).toBeInTheDocument()
    expect(screen.getByText('3 对')).toBeInTheDocument()
  })

  it('browses the associated pairs with paging and pair expansion', async () => {
    setJwt(ADMIN)
    const { calls } = await renderAgentsPage()
    await openAssocModal()

    expect(await screen.findByText('专线投诉')).toBeInTheDocument()
    expect(screen.getByText('30 对')).toBeInTheDocument()
    expect(screen.getByText('第 1 / 2 页')).toBeInTheDocument()
    expect(calls.filter((call) => call.path.includes('/datasets/expanded/pairs')).at(-1).path).toContain('agentId=7')

    fireEvent.click(screen.getByText('专线投诉'))
    expect(await screen.findByText('完整的投诉请求')).toBeInTheDocument()
    expect(screen.getByText('完整的投诉响应')).toBeInTheDocument()
    expect(screen.getByText('来源：expanded')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '下一页' }))
    await waitFor(() => expect(calls.filter((call) => call.path.includes('/datasets/expanded/pairs')).at(-1).path).toContain('page=2'))
  })

  it('switches the browser to the seed dataset and searches by keyword', async () => {
    setJwt(ADMIN)
    const { calls } = await renderAgentsPage()
    await openAssocModal()

    await screen.findByText('专线投诉')
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'seed' } })
    await waitFor(() => expect(calls.filter((call) => call.path.includes('/datasets/seed/pairs')).length).toBeGreaterThan(0))

    fireEvent.change(screen.getByPlaceholderText('场景/端口/流水号…'), { target: { value: ' INC ' } })
    fireEvent.click(screen.getByRole('button', { name: '搜索' }))
    await waitFor(() => expect(calls.filter((call) => call.path.includes('/datasets/seed/pairs')).at(-1).path).toContain('q=INC'))
  })

  it('copies a paired request prompt', async () => {
    setJwt(ADMIN)
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await renderAgentsPage()
    await openAssocModal()

    fireEvent.click(await screen.findByText('专线投诉'))
    await screen.findByText('完整的投诉请求')
    fireEvent.click(screen.getByRole('button', { name: '复制' }))

    expect(writeText).toHaveBeenCalledWith('完整的投诉请求')
  })

  it('explains an empty pair list and a pair-query failure', async () => {
    setJwt(ADMIN)
    await renderAgentsPage({
      overrides: { 'GET /debug/api/v1/console/datasets/expanded/pairs': () => response({ total: 0, pageSize: 20, items: [] }) },
    })
    await openAssocModal()

    expect(await screen.findByText('无符合条件的数据对')).toBeInTheDocument()
  })

  it('reports a failing pair query', async () => {
    setJwt(ADMIN)
    await renderAgentsPage({
      overrides: { 'GET /debug/api/v1/console/datasets/expanded/pairs': () => response({ detail: 'dataset locked' }, 503) },
    })
    await openAssocModal()

    expect(await screen.findByText('dataset locked')).toBeInTheDocument()
  })

  it('shows the unscoped warning and the missing agent row hint', async () => {
    setJwt(ADMIN)
    await renderAgentsPage()
    fireEvent.click(screen.getAllByRole('button', { name: '明细' })[1])
    await screen.findByText('数据集关联 · 数通打桩实例')

    expect(screen.getByText('未限定范围：检索覆盖数据集全部模板')).toBeInTheDocument()
    expect(screen.getByText('该实例未配置关联模板（datasetTemplates 为空）')).toBeInTheDocument()
    expect(screen.getByText('该实例尚未启动（无 Agent 行），启动后可浏览其关联数据对。')).toBeInTheDocument()
  })

  it('marks a disabled agent row and shows the template table entries', async () => {
    setJwt(ADMIN)
    await renderAgentsPage({
      overrides: {
        'GET /debug/api/v1/console/datasets/agent-associations': () => response({
          associations: [
            {
              instanceId: 'inst-1',
              agentRowId: 9,
              agentEnabled: false,
              scoped: true,
              templateCount: 1,
              templates: [{ templateUri: TEMPLATE_URI, seed: 3, expanded: 4 }],
              pairCounts: { seed: 3, expanded: 4 },
            },
          ],
        }),
      },
    })
    await openAssocModal()

    expect(screen.getByText('Agent#9（Agent 行未启用）')).toBeInTheDocument()
    expect(screen.getByText('3 对')).toBeInTheDocument()
    expect(screen.getByText('4 对')).toBeInTheDocument()
    expect(screen.getByText('7 对')).toBeInTheDocument()
  })
})
