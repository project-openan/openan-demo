// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import DatasetRequestPicker from '../../src/components/DatasetRequestPicker.jsx'
import { installServer, response } from '../helpers.js'

const PAIRS = [
  {
    pairId: 'seed-001',
    protocol: 'Task-T',
    scenario: '专线投诉处理',
    requestPrompt: '工单 INC-001 投诉无法上网',
    requestPromptPreview: '工单 INC-001 投诉…',
    responseText: '已定位为光模块故障',
    responseArtifactName: 'complaint-result',
  },
  {
    pairId: 'seed-002',
    protocol: 'Negotiation-T',
    scenario: '信息协商',
    requestPrompt: '协商请求报文',
    requestPromptPreview: '协商请求…',
    responseText: '协商接受',
    responseArtifactName: 'negotiation-result',
  },
]

function pickerServer(overrides = {}) {
  return installServer((call) => {
    if (call.path.startsWith('/debug/api/v1/console/datasets/')) {
      const pageSize = Number(new URLSearchParams(call.path.split('?')[1]).get('pageSize'))
      return response({
        total: overrides.total ?? PAIRS.length,
        pageSize,
        templateUris: ['Task-T/network-layer/private-line-complaint/v1'],
        items: overrides.items ?? PAIRS,
      })
    }
    throw new Error(`unexpected request: ${call.path}`)
  })
}

function renderPicker(props = {}) {
  const onPick = vi.fn()
  const onClose = vi.fn()
  const utils = render(
    <DatasetRequestPicker open onClose={onClose} onPick={onPick} agentRowId={null} templates={null} {...props} />,
  )
  return { ...utils, onPick, onClose }
}

const pairRequestCall = (calls) => calls.filter((call) => call.path.includes('/datasets/')).at(-1)

describe('DatasetRequestPicker', () => {
  it('renders nothing and issues no request while closed', () => {
    const { calls } = pickerServer()
    const { container } = render(
      <DatasetRequestPicker open={false} onClose={() => {}} onPick={() => {}} agentRowId={null} templates={null} />,
    )

    expect(container).toBeEmptyDOMElement()
    expect(calls).toHaveLength(0)
  })

  it('loads the first page of the expanded dataset when opened', async () => {
    const { calls } = pickerServer()
    renderPicker()

    expect(await screen.findByText('seed-001')).toBeInTheDocument()
    expect(pairRequestCall(calls).path).toBe('/debug/api/v1/console/datasets/expanded/pairs?page=1&pageSize=12')
    expect(screen.getByText('2 对')).toBeInTheDocument()
    expect(screen.getByText('第 1 / 1 页')).toBeInTheDocument()
  })

  it('requests the seed dataset when switching the dataset selector', async () => {
    const { calls } = pickerServer()
    renderPicker()
    await screen.findByText('seed-001')

    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'seed' } })

    await waitFor(() => expect(pairRequestCall(calls).path).toContain('/datasets/seed/pairs?'))
  })

  it('filters by template and resets paging', async () => {
    const { calls } = pickerServer({ total: 40 })
    renderPicker()
    await screen.findByText('seed-001')

    fireEvent.change(screen.getAllByRole('combobox')[1], { target: { value: 'Task-T/network-layer/private-line-complaint/v1' } })

    await waitFor(() => {
      const last = pairRequestCall(calls)
      expect(last.path).toContain('templateUri=Task-T%2Fnetwork-layer%2Fprivate-line-complaint%2Fv1')
      expect(last.path).toContain('page=1')
    })
  })

  it('prefers the agent-scoped templates over the response template list', async () => {
    pickerServer()
    renderPicker({ templates: ['Authorization-T/authorization-policy-management/v1'] })
    await screen.findByText('seed-001')

    const options = within(screen.getAllByRole('combobox')[1]).getAllByRole('option')

    expect(options.map((option) => option.value)).toEqual(['全部', 'Authorization-T/authorization-policy-management/v1'])
  })

  it('sends the agent row id and the keyword query', async () => {
    const { calls } = pickerServer()
    renderPicker({ agentRowId: 7 })
    await screen.findByText('seed-001')

    expect(screen.getByText(/Agent#7 关联范围/)).toBeInTheDocument()
    expect(pairRequestCall(calls).path).toContain('agentId=7')

    fireEvent.change(screen.getByPlaceholderText('场景/端口/流水号…'), { target: { value: ' INC-001 ' } })
    fireEvent.click(screen.getByText('搜索'))

    await waitFor(() => expect(pairRequestCall(calls).path).toContain('q=INC-001'))
  })

  it('expands a pair to show the rendered prompt and toggles the paired response', async () => {
    pickerServer()
    renderPicker()

    fireEvent.click(await screen.findByText('专线投诉处理'))
    expect(await screen.findByText('工单 INC-001 投诉无法上网')).toBeInTheDocument()
    expect(screen.queryByText('已定位为光模块故障')).toBeNull()

    fireEvent.click(screen.getByText('查看配对响应'))
    expect(screen.getByText('已定位为光模块故障')).toBeInTheDocument()
    expect(screen.getByText(/artifact.name: complaint-result/)).toBeInTheDocument()

    fireEvent.click(screen.getByText('隐藏配对响应'))
    expect(screen.queryByText('已定位为光模块故障')).toBeNull()
  })

  it('copies the request prompt from the expanded card', async () => {
    pickerServer()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderPicker()

    fireEvent.click(await screen.findByText('专线投诉处理'))
    fireEvent.click(screen.getByText('复制'))

    expect(writeText).toHaveBeenCalledWith('工单 INC-001 投诉无法上网')
  })

  it('hands the chosen pair to onPick without closing through the card header', async () => {
    pickerServer()
    const { onPick } = renderPicker()
    await screen.findByText('seed-001')

    fireEvent.click(screen.getAllByText('选用 →')[0])

    expect(onPick).toHaveBeenCalledWith(PAIRS[0])
  })

  it('closes on overlay click but not on dialog click', async () => {
    pickerServer()
    const { onClose, container } = renderPicker()
    await screen.findByText('seed-001')

    fireEvent.click(container.querySelector('.modal-dialog'))
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(container.querySelector('.modal-overlay'))
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByText('✕'))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('pages forward and back, disabling the buttons at the edges', async () => {
    const { calls } = pickerServer({ total: 30 })
    renderPicker()
    await screen.findByText('seed-001')

    expect(screen.getByText('上一页')).toBeDisabled()
    expect(screen.getByText('第 1 / 3 页')).toBeInTheDocument()

    fireEvent.click(screen.getByText('下一页'))
    await waitFor(() => expect(pairRequestCall(calls).path).toContain('page=2'))
    expect(screen.getByText('第 2 / 3 页')).toBeInTheDocument()

    fireEvent.click(screen.getByText('上一页'))
    await waitFor(() => expect(pairRequestCall(calls).path).toContain('page=1'))
  })

  it('reports a failed dataset query', async () => {
    installServer(() => response({ detail: 'dataset unavailable' }, 500))
    renderPicker()

    expect(await screen.findByText('dataset unavailable')).toBeInTheDocument()
  })

  it('explains an empty result set', async () => {
    pickerServer({ items: [], total: 0 })
    renderPicker()

    expect(await screen.findByText('无符合条件的数据对')).toBeInTheDocument()
    expect(screen.getByText('0 对')).toBeInTheDocument()
  })
})
