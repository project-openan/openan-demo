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

// 保护的行为：数据集请求选择器的筛选/分页/展开/复制/选取与关闭，
// 以及按关联范围渲染标题和模板下拉的数据来源。
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import i18n from '../src/i18n/index.js'
import DatasetRequestPicker from '../src/components/DatasetRequestPicker.jsx'
import { installFetchRoutes, jsonResponse } from './helpers/http.js'

const PAIRS = [
  {
    pairId: 'pair-1',
    protocol: 'Task-T',
    scenario: 'fault handling',
    requestPromptPreview: 'please handle',
    requestPrompt: 'please handle this fault',
    responseText: 'handled',
    responseArtifactName: 'artifact-1',
  },
  {
    pairId: 'pair-2',
    protocol: 'Unknown-T',
    scenario: 'odd protocol',
    requestPromptPreview: 'odd',
    requestPrompt: 'odd prompt',
    responseText: 'odd response',
    responseArtifactName: 'artifact-2',
  },
]

function routes(extra = [], overrides = {}) {
  return [
    ...extra,
    {
      method: 'GET',
      match: '/console/datasets/',
      reply: (request) =>
        overrides.pairs
          ? overrides.pairs(request)
          : jsonResponse({ total: 2, pageSize: 12, templateUris: ['Task-T/a/v1'], items: PAIRS }),
    },
  ]
}

function renderPicker(props = {}, httpRoutes = routes()) {
  const http = installFetchRoutes(httpRoutes)
  const onClose = vi.fn()
  const onPick = vi.fn()
  const view = render(
    <DatasetRequestPicker open onClose={onClose} agentRowId={null} templates={null} onPick={onPick} {...props} />,
  )
  return { http, onClose, onPick, ...view }
}

function lastUrl(http) {
  return http.find('GET', '/console/datasets/').at(-1).url
}

function selectWithOption(container, value) {
  return [...container.querySelectorAll('select')].find((select) =>
    [...select.options].some((option) => option.value === value),
  )
}

describe('数据加载与筛选', () => {
  it('关闭状态下不渲染任何内容', () => {
    const { container } = renderPicker({ open: false })

    expect(container).toBeEmptyDOMElement()
  })

  it('打开后按分页与语言拉取数据，展示条数徽标', async () => {
    const { http, container } = renderPicker()

    await waitFor(() => expect(container.textContent).toContain('fault handling'))
    expect(lastUrl(http)).toContain('page=1')
    expect(lastUrl(http)).toContain('pageSize=12')
    expect(lastUrl(http)).toContain('lang=zh')
    expect(container.textContent).toContain(i18n.t('picker.pairCount', { total: 2 }))
    expect(screen.getByText(i18n.t('picker.title'))).toBeInTheDocument()
  })

  it('关联到智能体时标题带 id 并带 agentId 参数', async () => {
    const { http, container } = renderPicker({ agentRowId: 7 })

    await waitFor(() => expect(container.textContent).toContain('fault handling'))
    expect(lastUrl(http)).toContain('agentId=7')
    expect(screen.getByText(i18n.t('picker.titleWithAgent', { id: 7 }))).toBeInTheDocument()
  })

  it('数据集/模板/关键词筛选都进入请求参数', async () => {
    const { http, container } = renderPicker({ templates: ['Task-T/a/v1'] })

    await waitFor(() => expect(container.textContent).toContain('fault handling'))

    fireEvent.change(selectWithOption(container, 'seed'), { target: { value: 'seed' } })
    await waitFor(() => expect(lastUrl(http)).toContain('/datasets/seed/pairs'))

    fireEvent.change(selectWithOption(container, 'Task-T/a/v1'), { target: { value: 'Task-T/a/v1' } })
    await waitFor(() => expect(lastUrl(http)).toContain('templateUri=Task-T%2Fa%2Fv1'))

    fireEvent.change(screen.getByPlaceholderText(i18n.t('picker.searchPlaceholder')), { target: { value: 'fault' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('common.search') }))
    await waitFor(() => expect(lastUrl(http)).toContain('q=fault'))
  })

  it('未传 templates 时用响应里的模板列表做下拉', async () => {
    const { container } = renderPicker()

    await waitFor(() => expect(container.textContent).toContain('fault handling'))
    expect(screen.getByRole('option', { name: 'Task-T/a/v1' })).toBeInTheDocument()
  })

  it('加载失败展示错误', async () => {
    const { container } = renderPicker({}, routes([], { pairs: () => jsonResponse({ detail: 'pairs down' }, 500) }))

    await waitFor(() => expect(container.querySelector('.error-text')).toHaveTextContent('pairs down'))
  })

  it('无匹配请求对时给出空态', async () => {
    const { container } = renderPicker(
      {},
      routes([], { pairs: () => jsonResponse({ total: 0, pageSize: 12, templateUris: [], items: [] }) }),
    )

    await waitFor(() => expect(container.textContent).toContain(i18n.t('picker.noPairs')))
  })
})

describe('分页', () => {
  it('按总条数启用翻页并回到第一页', async () => {
    const { http, container } = renderPicker(
      {},
      routes([], {
        pairs: () => jsonResponse({ total: 30, pageSize: 12, templateUris: [], items: PAIRS }),
      }),
    )

    await waitFor(() => expect(container.textContent).toContain('fault handling'))
    expect(container.textContent).toContain(i18n.t('picker.pageInfo', { page: 1, total: 3 }))
    expect(screen.getByRole('button', { name: i18n.t('picker.prevPage') })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: i18n.t('picker.nextPage') }))
    await waitFor(() => expect(lastUrl(http)).toContain('page=2'))

    fireEvent.click(screen.getByRole('button', { name: i18n.t('picker.prevPage') }))
    await waitFor(() => expect(lastUrl(http)).toContain('page=1'))
  })
})

describe('请求对详情与选取', () => {
  it('展开后展示请求报文、响应（可切换）与复制', async () => {
    const { container } = renderPicker()
    await waitFor(() => expect(container.textContent).toContain('fault handling'))

    const header = screen.getByText('fault handling').closest('.pair-card-header')
    fireEvent.click(header)

    expect(container.textContent).toContain('please handle this fault')
    expect(container.textContent).toContain(i18n.t('picker.requestMessage'))
    expect(container.textContent).not.toContain('handled')
    expect(container.textContent).not.toContain('artifact.name: artifact-1')

    fireEvent.click(screen.getByRole('button', { name: i18n.t('picker.showResponse') }))
    expect(container.textContent).toContain('handled')
    expect(container.textContent).toContain('artifact.name: artifact-1')
    fireEvent.click(screen.getByRole('button', { name: i18n.t('picker.hideResponse') }))
    expect(container.textContent).not.toContain('handled')

    fireEvent.click(screen.getByRole('button', { name: i18n.t('picker.copy') }))
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('please handle this fault')

    fireEvent.click(header)
    expect(container.textContent).not.toContain('please handle this fault')
  })

  it('选取按钮回调请求对且不触发展开', async () => {
    const { container, onPick } = renderPicker()
    await waitFor(() => expect(container.textContent).toContain('fault handling'))

    fireEvent.click(screen.getAllByRole('button', { name: new RegExp(i18n.t('picker.pick')) })[0])

    expect(onPick).toHaveBeenCalledWith(PAIRS[0])
    expect(container.textContent).not.toContain('please handle this fault')
  })
})

describe('关闭交互', () => {
  it('关闭按钮与遮罩都触发 onClose，弹窗内点击不触发', async () => {
    const { container, onClose } = renderPicker()
    await waitFor(() => expect(container.textContent).toContain('fault handling'))

    fireEvent.click(container.querySelector('.modal-dialog'))
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '✕' }))
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.click(container.querySelector('.modal-overlay'))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
