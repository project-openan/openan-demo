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

// 保护的行为：数据集页的种子/扩展两套数据视图、按工单/协议/智能体关联范围筛选、
// 扩展集的分页与按需加载对详情、关联范围明细，以及加载失败与语言参数。
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import i18n from '../src/i18n/index.js'
import DatasetPage from '../src/pages/Dataset.jsx'
import { installFetchRoutes, jsonResponse } from './helpers/http.js'

const SEED_PAIRS = [
  {
    pairId: 'seed-1',
    templateUri: 'Task-T/a/v1',
    workOrder: 'WO-1',
    protocol: 'Task-T',
    scenario: 'fault handling',
    order: 1,
    direction: 'outbound',
    requestPrompt: 'please handle this fault',
    partsText: 'parts one',
    responseArtifactName: 'artifact-1',
    responseText: 'handled',
    source: 'seed',
  },
  {
    pairId: 'seed-2',
    templateUri: 'Notification-T/b/v1',
    workOrder: 'WO-2',
    protocol: 'Notification-T',
    scenario: 'subscribed',
    order: 2,
    direction: 'inbound',
    requestPrompt: 'subscribe events',
    partsText: 'parts two',
    responseArtifactName: 'artifact-2',
    responseText: 'subscribed',
    source: 'expanded',
  },
]

const EXPANDED_PAIRS = [
  {
    pairId: 'exp-1',
    templateUri: 'Task-T/a/v1',
    protocol: 'Task-T',
    scenario: 'expanded fault',
    order: 1,
    direction: 'outbound',
    workOrder: 'WO-9',
  },
  {
    pairId: 'exp-2',
    templateUri: 'Authorization-T/c/v1',
    protocol: 'Authorization-T',
    scenario: 'expanded auth',
    order: 2,
    direction: 'inbound',
    workOrder: 'WO-9',
  },
]

const FULL_PAIR = {
  pairId: 'exp-1',
  templateUri: 'Task-T/a/v1',
  workOrder: 'WO-9',
  protocol: 'Task-T',
  scenario: 'expanded fault',
  order: 1,
  direction: 'outbound',
  requestPrompt: 'full prompt text',
  partsText: 'full parts',
  responseArtifactName: 'full artifact',
  responseText: 'full response',
  source: 'expanded',
}

const ASSOCIATIONS = [
  {
    instanceId: 'inst-1',
    agentRowId: 3,
    name: 'Mock A',
    port: 9001,
    scoped: true,
    pairCounts: { seed: 2, expanded: 3 },
    templates: [{ templateUri: 'Task-T/a/v1', seed: 2, expanded: 3 }],
  },
  {
    instanceId: 'inst-2',
    name: 'Mock B',
    scoped: false,
    pairCounts: { seed: 0, expanded: 0 },
    templates: [],
  },
]

function routes(extra = []) {
  return [
    ...extra,
    { method: 'GET', match: '/api/v1/console/datasets/agent-associations', reply: jsonResponse({ associations: ASSOCIATIONS }) },
    { method: 'GET', match: '/console/demo-dataset', reply: jsonResponse({ pairs: SEED_PAIRS }) },
    {
      method: 'GET',
      match: '/console/datasets/expanded/pairs/exp-1',
      reply: jsonResponse(FULL_PAIR),
    },
    {
      method: 'GET',
      match: '/console/datasets/expanded/pairs',
      reply: jsonResponse({
        total: 42,
        pageSize: 20,
        protocols: ['Task-T', 'Notification-T'],
        templateUris: ['Task-T/a/v1', 'Authorization-T/c/v1'],
        agentScopeTemplates: ['Task-T/a/v1'],
        items: EXPANDED_PAIRS,
      }),
    },
    {
      method: 'GET',
      match: '/api/v1/console/datasets?lang=',
      reply: jsonResponse({ datasets: [{ id: 'seed', pairCount: 2 }, { id: 'expanded', pairCount: 42 }] }),
    },
  ]
}

function renderPage() {
  return render(
    <MemoryRouter>
      <DatasetPage />
    </MemoryRouter>,
  )
}

function selectWithOption(container, value) {
  return [...container.querySelectorAll('select')].find((select) =>
    [...select.options].some((option) => option.value === value),
  )
}

async function openExpanded(container) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${i18n.t('dataset.expandedTab')}`) }))
  await waitFor(() => expect(container.textContent).toContain('expanded fault'))
}

describe('页面框架与关联范围', () => {
  it('渲染标题、两套数据集的条数与智能体下拉', async () => {
    installFetchRoutes(routes())
    const { container } = renderPage()

    expect(screen.getAllByText(i18n.t('nav.dataset')).length).toBeGreaterThan(0)
    expect(screen.getByText(i18n.t('dataset.subtitle'))).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: new RegExp(`^${i18n.t('dataset.seedTab')}`) })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: new RegExp(`^${i18n.t('dataset.expandedTab')}`) })).toBeInTheDocument()
    expect(container.textContent).toContain(i18n.t('dataset.pairCountShort', { total: 2 }))
    expect(container.textContent).toContain(i18n.t('dataset.pairCountShort', { total: 42 }))

    await waitFor(() => expect(container.textContent).toContain('Mock A :9001'))
    expect(container.textContent).toContain(i18n.t('dataset.allAgents'))
    expect(container.textContent).toContain(i18n.t('dataset.allShort'))
  })

  it('展开/收起关联范围明细，展示种子/扩展条数与模板清单', async () => {
    installFetchRoutes(routes())
    const { container } = renderPage()
    await screen.findByRole('button', { name: new RegExp(`^${i18n.t('dataset.seedTab')}`) })

    fireEvent.click(screen.getByRole('button', { name: i18n.t('dataset.assocDetail') }))

    await waitFor(() => expect(container.textContent).toContain('Mock A :9001'))
    expect(container.textContent).toContain(i18n.t('dataset.seedPairs', { total: 2 }))
    expect(container.textContent).toContain(i18n.t('dataset.expandedPairs', { total: 3 }))
    expect(container.textContent).toContain('Agent#3')
    expect(container.textContent).toContain('Task-T/a/v1')
    expect(container.textContent).toContain(i18n.t('dataset.noScopeHint'))

    fireEvent.click(screen.getByRole('button', { name: i18n.t('dataset.hideAssocDetail') }))
    expect(container.textContent).not.toContain(i18n.t('dataset.noScopeHint'))
  })

  it('选择带范围的智能体后，种子集只保留其模板下的请求对', async () => {
    installFetchRoutes(routes())
    const { container } = renderPage()
    await screen.findByText(/#1 fault handling/)

    const agentSelect = selectWithOption(container, 'inst-1:3')
    fireEvent.change(agentSelect, { target: { value: 'inst-1:3' } })

    await waitFor(() => expect(screen.queryByText(/#2 subscribed/)).not.toBeInTheDocument())
    expect(screen.getByText(/#1 fault handling/)).toBeInTheDocument()
    // 有范围时请求对头部不再展示工单号
    expect(screen.getByText(/#1 fault handling/).closest('.pair-card-header').textContent).not.toContain('WO-1')
  })

  it('数据源说明随页签切换', async () => {
    installFetchRoutes(routes())
    const { container } = renderPage()
    await screen.findByText(/#1 fault handling/)

    expect(container.textContent).toContain(i18n.t('dataset.meta.seed.source'))
    await openExpanded(container)
    expect(container.textContent).toContain(i18n.t('dataset.meta.expanded.source'))
  })
})

describe('种子数据集', () => {
  it('展示全部请求对，按工单与协议筛选', async () => {
    installFetchRoutes(routes())
    const { container } = renderPage()
    await screen.findByText(/#1 fault handling/)

    expect(screen.getByText(/#2 subscribed/)).toBeInTheDocument()
    expect(container.textContent).toContain(i18n.t('dataset.pairCount', { total: 2 }))

    const workOrderSelect = selectWithOption(container, '__all__')
    fireEvent.change(workOrderSelect, { target: { value: 'WO-1' } })
    await waitFor(() => expect(screen.queryByText(/#2 subscribed/)).not.toBeInTheDocument())
    expect(container.textContent).toContain(i18n.t('dataset.pairCount', { total: 1 }))

    fireEvent.change(selectWithOption(container, '__all__'), { target: { value: '__all__' } })
    const protocolSelect = selectWithOption(container, 'Notification-T')
    fireEvent.change(protocolSelect, { target: { value: 'Notification-T' } })
    await waitFor(() => expect(screen.queryByText(/#1 fault handling/)).not.toBeInTheDocument())
    expect(screen.getByText(/#2 subscribed/)).toBeInTheDocument()
  })

  it('展开请求对展示完整报文并可复制', async () => {
    installFetchRoutes(routes())
    const { container } = renderPage()
    await screen.findByText(/#1 fault handling/)

    const header = screen.getByText(/#1 fault handling/).closest('.pair-card-header')
    fireEvent.click(header)

    expect(container.textContent).toContain('please handle this fault')
    expect(container.textContent).toContain('handled')
    expect(container.textContent).toContain('seed-1')
    expect(container.textContent).toContain('parts one')
    expect(container.textContent).toContain(i18n.t('dataset.source', { source: 'seed' }))
    expect(header.textContent).toContain('WO-1')

    fireEvent.click(screen.getByRole('button', { name: i18n.t('dataset.copy') }))
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('please handle this fault')

    fireEvent.click(header)
    expect(container.textContent).not.toContain('please handle this fault')
  })

  it('种子集加载失败展示错误卡片', async () => {
    installFetchRoutes(
      routes([
        { method: 'GET', match: '/console/demo-dataset', reply: jsonResponse({ detail: 'seed down' }, 500) },
      ]),
    )
    const { container } = renderPage()

    await waitFor(() => expect(container.textContent).toContain(i18n.t('dataset.loadFailed', { error: 'seed down' })))
  })
})

describe('扩展数据集', () => {
  it('请求带上分页与语言参数，展示可选协议与模板', async () => {
    const http = installFetchRoutes(routes())
    const { container } = renderPage()
    await screen.findByText(/#1 fault handling/)
    await openExpanded(container)

    const url = http.find('GET', '/console/datasets/expanded/pairs').at(-1).url
    expect(url).toContain('page=1')
    expect(url).toContain('pageSize=20')
    expect(url).toContain('lang=zh')

    expect(container.textContent).toContain(i18n.t('dataset.pairCount', { total: 42 }))
    expect(container.textContent).toContain(i18n.t('dataset.expandedHint'))
    expect(selectWithOption(container, 'Notification-T')).toBeTruthy()
    expect(selectWithOption(container, 'Authorization-T/c/v1')).toBeTruthy()
  })

  it('协议/模板/关键词筛选都回到第一页并进入请求参数', async () => {
    const http = installFetchRoutes(routes())
    const { container } = renderPage()
    await openExpanded(container)

    const url = () => http.find('GET', '/console/datasets/expanded/pairs').at(-1).url

    fireEvent.change(selectWithOption(container, 'Task-T'), { target: { value: 'Task-T' } })
    await waitFor(() => expect(url()).toContain('protocol=Task-T'))

    fireEvent.change(selectWithOption(container, 'Task-T/a/v1'), { target: { value: 'Task-T/a/v1' } })
    await waitFor(() => expect(url()).toContain('templateUri=Task-T%2Fa%2Fv1'))

    fireEvent.change(screen.getByPlaceholderText(i18n.t('dataset.keywordPlaceholder')), { target: { value: 'fault' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('common.search') }))
    await waitFor(() => expect(url()).toContain('q=fault'))
  })

  it('分页按钮按总数启用与翻页', async () => {
    const http = installFetchRoutes(routes())
    const { container } = renderPage()
    await openExpanded(container)

    const url = () => http.find('GET', '/console/datasets/expanded/pairs').at(-1).url
    expect(container.textContent).toContain(i18n.t('dataset.pageInfo', { page: 1, totalPages: 3 }))
    expect(screen.getByRole('button', { name: i18n.t('dataset.prevPage') })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: i18n.t('dataset.nextPage') }))
    await waitFor(() => expect(url()).toContain('page=2'))
    expect(screen.getByRole('button', { name: i18n.t('dataset.prevPage') })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: i18n.t('dataset.prevPage') }))
    await waitFor(() => expect(url()).toContain('page=1'))
  })

  it('选中带范围的智能体时展示范围提示并把 agentId 带进请求', async () => {
    const http = installFetchRoutes(routes())
    const { container } = renderPage()
    await screen.findByText(/#1 fault handling/)

    fireEvent.change(selectWithOption(container, 'inst-1:3'), { target: { value: 'inst-1:3' } })
    await openExpanded(container)

    const url = http.find('GET', '/console/datasets/expanded/pairs').at(-1).url
    expect(url).toContain('agentId=3')
    expect(container.textContent).toContain(i18n.t('dataset.agentScopeFiltered', { num: 1 }))
  })

  it('展开扩展请求对时按需拉取详情', async () => {
    const http = installFetchRoutes(routes())
    const { container } = renderPage()
    await openExpanded(container)

    const header = screen.getByText(/#1 expanded fault/).closest('.pair-card-header')
    fireEvent.click(header)

    expect(container.textContent).toContain(i18n.t('common.loading'))
    await waitFor(() => expect(container.textContent).toContain('full prompt text'))
    expect(container.textContent).toContain('full response')
    expect(http.find('GET', '/datasets/expanded/pairs/exp-1').at(-1).url).toContain('lang=zh')
  })

  it('详情加载失败时展示错误文案', async () => {
    installFetchRoutes(
      routes([{ method: 'GET', match: '/datasets/expanded/pairs/exp-1', reply: jsonResponse({ detail: 'detail down' }, 500) }]),
    )
    const { container } = renderPage()
    await openExpanded(container)

    fireEvent.click(screen.getByText(/#1 expanded fault/).closest('.pair-card-header'))

    await waitFor(() => expect(container.textContent).toContain(i18n.t('dataset.loadFailed', { error: 'detail down' })))
  })

  it('扩展集加载失败展示错误卡片', async () => {
    installFetchRoutes(
      routes([{ method: 'GET', match: '/console/datasets/expanded/pairs', reply: jsonResponse({ detail: 'expanded down' }, 500) }]),
    )
    const { container } = renderPage()
    await screen.findByText(/#1 fault handling/)

    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${i18n.t('dataset.expandedTab')}`) }))

    await waitFor(() => expect(container.textContent).toContain(i18n.t('dataset.loadFailed', { error: 'expanded down' })))
  })

  it('英文界面下请求 lang=en', async () => {
    await i18n.changeLanguage('en')
    const http = installFetchRoutes(routes())
    renderPage()

    await waitFor(() => expect(http.find('GET', '/console/demo-dataset').length).toBeGreaterThan(0))
    expect(http.find('GET', '/console/demo-dataset').at(-1).url).toContain('lang=en')
    expect(http.find('GET', '/api/v1/console/datasets?lang=').at(-1).url).toContain('lang=en')
  })
})

describe('种子集空范围提示', () => {
  it('种子集空过滤结果没有请求对卡片', async () => {
    installFetchRoutes(routes())
    const { container } = renderPage()
    await screen.findByText(/#1 fault handling/)

    fireEvent.change(selectWithOption(container, 'inst-2:default'), { target: { value: 'inst-2:default' } })

    // 未限定范围的智能体不改变种子集内容
    expect(screen.getByText(/#1 fault handling/)).toBeInTheDocument()
    expect(within(container.querySelector('.page')).getByText(/#2 subscribed/)).toBeInTheDocument()
  })
})
