// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import DatasetPage from '../../src/pages/Dataset.jsx'
import { ADMIN, installServer, renderWithRouter, response, setJwt } from '../helpers.js'

const TEMPLATE_A = 'Task-T/network-layer/private-line-complaint/v1'
const TEMPLATE_B = 'Negotiation-T/information-negotiation/propose/v1'

const SEED_PAIRS = [
  {
    pairId: 's1',
    protocol: 'Task-T',
    order: 1,
    scenario: '专线投诉',
    direction: 'inbound',
    workOrder: 'WO-1',
    templateUri: TEMPLATE_A,
    partsText: 'parts-1',
    requestPrompt: '请求报文 1',
    responseText: '响应报文 1',
    responseArtifactName: 'artifact-1',
    source: 'demo-collect',
  },
  {
    pairId: 's2',
    protocol: 'Negotiation-T',
    order: 2,
    scenario: '信息协商',
    direction: 'outbound',
    workOrder: 'WO-2',
    templateUri: TEMPLATE_B,
    partsText: 'parts-2',
    requestPrompt: '请求报文 2',
    responseText: '响应报文 2',
    responseArtifactName: 'artifact-2',
    source: 'demo-collect',
  },
]

const EXPANDED_PAIRS = [
  {
    pairId: 'e1',
    protocol: 'Task-T',
    order: 1,
    scenario: '扩写-专线',
    direction: 'inbound',
    templateUri: TEMPLATE_A,
    partsText: 'expanded-parts',
    requestPrompt: '扩写请求',
    responseText: '扩写响应',
    responseArtifactName: 'artifact-e1',
  },
]

const DATASETS = {
  datasets: [
    { id: 'seed', pairCount: 2, source: 'Demo 实采（2 对）' },
    { id: 'expanded', pairCount: 5000, source: '模板扩写（5000 对）' },
  ],
}

const ASSOCIATIONS = {
  associations: [
    {
      instanceId: 'inst-1',
      agentRowId: 7,
      agentEnabled: true,
      name: '无线打桩实例',
      port: 9100,
      scoped: true,
      templates: [{ templateUri: TEMPLATE_A, seed: 1, expanded: 2 }],
      pairCounts: { seed: 1, expanded: 2 },
    },
    {
      instanceId: '',
      name: '默认 Agent',
      scoped: false,
      templates: [],
      pairCounts: { seed: 0, expanded: 0 },
    },
  ],
}

function datasetServer(overrides = {}) {
  return installServer((call) => {
    const key = `${call.method} ${call.path.split('?')[0]}`
    if (overrides[key]) return overrides[key](call)
    if (key === 'GET /debug/api/v1/console/datasets') return response(DATASETS)
    if (key === 'GET /debug/api/v1/console/datasets/agent-associations') return response(ASSOCIATIONS)
    if (key === 'GET /debug/api/v1/console/demo-dataset') return response({ pairs: SEED_PAIRS, note: '种子数据集说明' })
    if (key === 'GET /debug/api/v1/console/datasets/expanded/pairs') {
      return response({ total: 30, pageSize: 20, protocols: ['Task-T'], templateUris: [TEMPLATE_A], items: EXPANDED_PAIRS })
    }
    if (key === 'GET /debug/api/v1/console/datasets/expanded/pairs/e1') {
      return response({ ...EXPANDED_PAIRS[0], requestPrompt: '完整扩写请求', responseText: '完整扩写响应' })
    }
    throw new Error(`unexpected request: ${key}`)
  })
}

async function renderDataset(options = {}) {
  setJwt(ADMIN)
  const server = datasetServer(options.overrides)
  const utils = renderWithRouter(<DatasetPage />, { route: '/dataset' })
  await screen.findByText('共 2 对')
  return { ...utils, ...server }
}

const combos = () => screen.getAllByRole('combobox')
// 工单号同时出现在筛选下拉的 option 里，这里只看数据对卡片的头部
const pairHeaderText = () => Array.from(document.querySelectorAll('.pair-card-header'))
  .map((el) => el.textContent)
  .join(' | ')
const datasetCalls = (calls, suffix) => calls.filter((call) => call.path.split('?')[0].endsWith(suffix))

describe('DatasetPage shell', () => {
  it('shows both dataset tabs with their pair counts and the active source', async () => {
    await renderDataset()

    expect(screen.getByRole('heading', { name: '数据集' })).toBeInTheDocument()
    expect(screen.getByText(/请求-响应成对数据集/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '种子数据集（2 对）' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '扩写数据集（5000 对）' })).toBeInTheDocument()
    expect(screen.getByText('Demo 实采（2 对）')).toBeInTheDocument()
  })

  it('toggles the association details panel', async () => {
    await renderDataset()

    fireEvent.click(screen.getByRole('button', { name: '关联明细' }))

    expect(screen.getByText('种子 1 对')).toBeInTheDocument()
    expect(screen.getByText('扩写 2 对')).toBeInTheDocument()
    expect(screen.getByText(`Agent#7`)).toBeInTheDocument()
    expect(screen.getByText(TEMPLATE_A)).toBeInTheDocument()
    expect(screen.getByText('未限定范围：检索时覆盖数据集全部模板')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '收起关联明细' }))
    expect(screen.queryByText('种子 1 对')).toBeNull()
  })

  it('builds the agent selector from the association list', async () => {
    await renderDataset()

    const options = screen.getAllByRole('option').map((option) => option.textContent)

    expect(options).toContain('无线打桩实例 :9100（3 对）')
    expect(options).toContain('默认 Agent（全部）')
  })
})

describe('DatasetPage seed tab', () => {
  it('lists the seed pairs and expands one into the full request/response', async () => {
    await renderDataset()

    expect(screen.getByText('种子数据集说明')).toBeInTheDocument()
    expect(screen.getByText('#1 专线投诉')).toBeInTheDocument()
    expect(pairHeaderText()).toContain('WO-1')
    expect(screen.getByText('inbound')).toBeInTheDocument()

    fireEvent.click(screen.getByText('#1 专线投诉'))

    expect(screen.getByText('请求报文 1')).toBeInTheDocument()
    expect(screen.getByText('响应报文 1')).toBeInTheDocument()
    expect(screen.getByText(/parts.text: parts-1/)).toBeInTheDocument()
    expect(screen.getByText(/artifact.name: artifact-1/)).toBeInTheDocument()
    expect(screen.getByText('来源：demo-collect')).toBeInTheDocument()
  })

  it('copies the request prompt of an expanded pair', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await renderDataset()

    fireEvent.click(screen.getByText('#1 专线投诉'))
    fireEvent.click(screen.getByRole('button', { name: '复制' }))

    expect(writeText).toHaveBeenCalledWith('请求报文 1')
  })

  it('filters the seed pairs by work order and protocol', async () => {
    await renderDataset()

    fireEvent.change(combos()[1], { target: { value: 'WO-2' } })
    expect(screen.getByText('共 1 对')).toBeInTheDocument()
    expect(screen.queryByText('#1 专线投诉')).toBeNull()
    expect(screen.getByText('#2 信息协商')).toBeInTheDocument()

    fireEvent.change(combos()[1], { target: { value: '全部' } })
    fireEvent.change(combos()[2], { target: { value: 'Task-T' } })
    expect(screen.getByText('共 1 对')).toBeInTheDocument()
    expect(screen.getByText('#1 专线投诉')).toBeInTheDocument()
  })

  it('filters by the selected agent scope and hides the work order column', async () => {
    await renderDataset()

    fireEvent.change(combos()[0], { target: { value: 'inst-1:7' } })

    expect(screen.getByText('共 1 对')).toBeInTheDocument()
    expect(screen.getByText('#1 专线投诉')).toBeInTheDocument()
    expect(screen.queryByText('#2 信息协商')).toBeNull()
    // 限定模板范围后不再展示工单号
    expect(pairHeaderText()).not.toContain('WO-1')
  })

  it('reports a failure of the demo dataset', async () => {
    setJwt(ADMIN)
    installServer((call) => {
      if (call.path === '/debug/api/v1/console/datasets') return response(DATASETS)
      if (call.path === '/debug/api/v1/console/datasets/agent-associations') return response(ASSOCIATIONS)
      return response({ detail: 'dataset file missing' }, 500)
    })
    renderWithRouter(<DatasetPage />, { route: '/dataset' })

    expect(await screen.findByText(/加载失败：dataset file missing/)).toBeInTheDocument()
  })
})

describe('DatasetPage expanded tab', () => {
  async function openExpanded() {
    fireEvent.click(screen.getByRole('button', { name: '扩写数据集（5000 对）' }))
    await screen.findByText('共 30 对')
  }

  it('lists expanded pairs with pagination hints', async () => {
    const { calls } = await renderDataset()
    await openExpanded()

    expect(screen.getByText('模板扩写（5000 对）')).toBeInTheDocument()
    expect(screen.getByText('#1 扩写-专线')).toBeInTheDocument()
    expect(screen.getByText('第 1 / 2 页')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '上一页' })).toBeDisabled()
    expect(datasetCalls(calls, 'expanded/pairs').at(-1).path).toContain('page=1')
  })

  it('pages through the expanded dataset', async () => {
    const { calls } = await renderDataset()
    await openExpanded()

    fireEvent.click(screen.getByRole('button', { name: '下一页' }))
    await waitFor(() => expect(datasetCalls(calls, 'expanded/pairs').at(-1).path).toContain('page=2'))
    expect(screen.getByText('第 2 / 2 页')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '下一页' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: '上一页' }))
    await waitFor(() => expect(datasetCalls(calls, 'expanded/pairs').at(-1).path).toContain('page=1'))
  })

  it('filters by protocol, template and keyword', async () => {
    const { calls } = await renderDataset()
    await openExpanded()

    fireEvent.change(combos()[1], { target: { value: 'Task-T' } })
    await waitFor(() => expect(datasetCalls(calls, 'expanded/pairs').at(-1).path).toContain('protocol=Task-T'))

    fireEvent.change(combos()[2], { target: { value: TEMPLATE_A } })
    await waitFor(() => expect(datasetCalls(calls, 'expanded/pairs').at(-1).path).toContain('templateUri='))

    fireEvent.change(screen.getByPlaceholderText('场景/端口/流水号…'), { target: { value: ' INC-001 ' } })
    fireEvent.click(screen.getByRole('button', { name: '搜索' }))
    await waitFor(() => expect(datasetCalls(calls, 'expanded/pairs').at(-1).path).toContain('q=INC-001'))
    expect(screen.getByText(/每对请求-响应共享同一工单号/)).toBeInTheDocument()
  })

  it('scopes the expanded dataset to the selected agent', async () => {
    const { calls } = await renderDataset({
      overrides: {
        'GET /debug/api/v1/console/datasets/expanded/pairs': () => response({
          total: 1,
          pageSize: 20,
          protocols: ['Task-T'],
          templateUris: [TEMPLATE_A],
          agentScopeTemplates: [TEMPLATE_A],
          items: EXPANDED_PAIRS,
        }),
      },
    })

    fireEvent.change(combos()[0], { target: { value: 'inst-1:7' } })
    fireEvent.click(screen.getByRole('button', { name: '扩写数据集（5000 对）' }))

    expect(await screen.findByText('已按智能体关联范围过滤（1 个模板）')).toBeInTheDocument()
    expect(datasetCalls(calls, 'expanded/pairs').at(-1).path).toContain('agentId=7')
  })

  it('loads the full pair on first expand and caches it afterwards', async () => {
    const { calls } = await renderDataset()
    await openExpanded()

    fireEvent.click(screen.getByText('#1 扩写-专线'))
    expect(await screen.findByText('完整扩写请求')).toBeInTheDocument()
    expect(screen.getByText('完整扩写响应')).toBeInTheDocument()

    fireEvent.click(screen.getByText('#1 扩写-专线'))
    fireEvent.click(screen.getByText('#1 扩写-专线'))
    await screen.findByText('完整扩写请求')
    expect(calls.filter((call) => call.path.endsWith('/pairs/e1'))).toHaveLength(1)
  })

  it('reports a failure while loading a pair detail', async () => {
    await renderDataset({
      overrides: {
        'GET /debug/api/v1/console/datasets/expanded/pairs/e1': () => response({ detail: 'pair not found' }, 404),
      },
    })
    await openExpanded()

    fireEvent.click(screen.getByText('#1 扩写-专线'))

    expect(await screen.findByText('加载失败：pair not found')).toBeInTheDocument()
  })

  it('reports a failure of the expanded dataset query', async () => {
    await renderDataset({
      overrides: {
        'GET /debug/api/v1/console/datasets/expanded/pairs': () => response({ detail: 'index unavailable' }, 503),
      },
    })

    fireEvent.click(screen.getByRole('button', { name: '扩写数据集（5000 对）' }))

    expect(await screen.findByText(/加载失败：index unavailable/)).toBeInTheDocument()
  })
})
