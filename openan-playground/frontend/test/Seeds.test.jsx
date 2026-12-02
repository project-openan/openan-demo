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

// 保护的行为：种子数据集的新建/编辑/删除（含 JSON 校验与确认框）、变体导入
// （文件解析/目标 Agent/模板）、变体启停，以及列表与变体表格的渲染。
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import i18n from '../src/i18n/index.js'
import SeedsPage from '../src/pages/Seeds.jsx'
import { TEMPLATE_URIS } from '../src/templates.js'
import { installFetchRoutes, jsonResponse } from './helpers/http.js'

const SEEDS = [
  {
    id: 1,
    name: 'seed one',
    templateUri: TEMPLATE_URIS[2],
    description: 'first seed',
    variantCount: 1,
    seedJson: { incident: { csn: 'INC-001' } },
  },
  {
    id: 2,
    name: 'seed two',
    templateUri: TEMPLATE_URIS[0],
    description: 'second seed',
    variantCount: 0,
    seedJson: {},
  },
]

const VARIANTS = [
  {
    id: 11,
    seedId: 1,
    agentId: 1,
    templateUri: TEMPLATE_URIS[2],
    variantJson: { incident: { csn: 'INC-002' } },
    enabled: true,
    source: 'import',
    seq: 0,
  },
  {
    id: 12,
    seedId: 1,
    agentId: 99,
    templateUri: TEMPLATE_URIS[2],
    variantJson: { incident: { csn: 'INC-003' } },
    enabled: false,
    source: 'manual',
    seq: 1,
  },
]

const AGENTS = [
  { id: 1, name: 'Default Agent', isDefault: true, enabled: true },
  { id: 2, name: 'Network Agent', isDefault: false, enabled: true },
  { id: 3, name: 'Disabled Agent', isDefault: false, enabled: false },
]

function routes(extra = []) {
  return [
    ...extra,
    { method: 'GET', match: '/api/v1/seeds', reply: jsonResponse(SEEDS) },
    { method: 'GET', match: '/api/v1/variants', reply: jsonResponse(VARIANTS) },
    { method: 'GET', match: '/api/v1/agents', reply: jsonResponse(AGENTS) },
    { method: 'POST', match: '/api/v1/seeds', reply: jsonResponse({ id: 3 }) },
    { method: 'PATCH', match: '/api/v1/seeds/1', reply: jsonResponse({ ok: true }) },
    { method: 'DELETE', match: '/api/v1/seeds/1', reply: jsonResponse({ ok: true }) },
    { method: 'PATCH', match: '/api/v1/variants/11', reply: jsonResponse({ ok: true }) },
    { method: 'POST', match: '/api/v1/variants/import', reply: jsonResponse({ imported: 2, firstSeq: 5 }) },
  ]
}

function renderPage(httpRoutes = routes()) {
  const http = installFetchRoutes(httpRoutes)
  const view = render(
    <MemoryRouter>
      <SeedsPage />
    </MemoryRouter>,
  )
  return { http, ...view }
}

function seedRow(container, index) {
  return container.querySelectorAll('table')[0].querySelectorAll('tbody tr')[index]
}

function variantRow(container, index) {
  return container.querySelectorAll('table')[1].querySelectorAll('tbody tr')[index]
}

function jsonArea(container) {
  return container.querySelector('textarea[rows="8"]')
}

// 种子名同时出现在列表与导入下拉中，等两处都渲染完再断言
async function waitForLoaded() {
  await waitFor(() => expect(screen.getAllByText('seed one').length).toBeGreaterThan(1))
}

describe('种子与变体列表', () => {
  it('渲染种子表格与变体表格（含 Agent 名、内容、启用状态、来源）', async () => {
    const { container } = renderPage()

    await waitForLoaded()
    expect(within(seedRow(container, 0)).getByText(TEMPLATE_URIS[2])).toBeInTheDocument()
    expect(within(seedRow(container, 0)).getByText('first seed')).toBeInTheDocument()
    expect(seedRow(container, 0).querySelectorAll('td')[0]).toHaveTextContent('1')
    expect(seedRow(container, 0).querySelectorAll('td')[3]).toHaveTextContent('1')

    await waitFor(() => expect(variantRow(container, 0)).toBeTruthy())
    expect(within(variantRow(container, 0)).getByText('Default Agent')).toBeInTheDocument()
    expect(within(variantRow(container, 0)).getByText(i18n.t('common.enabled'))).toHaveClass('success')
    expect(within(variantRow(container, 0)).getByText('import')).toBeInTheDocument()
    expect(variantRow(container, 0).querySelector('pre').textContent).toContain('INC-002')

    // 未知 Agent 显示占位，停用变体展示 neutral 文案
    expect(within(variantRow(container, 1)).getByText('-', { selector: 'td' })).toBeInTheDocument()
    expect(within(variantRow(container, 1)).getByText(i18n.t('common.disabled'))).toHaveClass('neutral')
  })

  it('导入目标 Agent 默认选中 isDefault 的 Agent，且只列出启用中的 Agent', async () => {
    const { container } = renderPage()

    await waitForLoaded()
    const agentSelect = [...container.querySelectorAll('select')].find((select) =>
      [...select.options].some((option) => option.textContent === 'Default Agent'),
    )

    expect(agentSelect).toHaveValue('1')
    expect([...agentSelect.options].map((option) => option.textContent)).toEqual(['Default Agent', 'Network Agent'])
  })

  it('数据加载失败展示错误', async () => {
    const { container } = renderPage([
      { method: 'GET', match: '/api/v1/seeds', reply: jsonResponse({ detail: 'seeds down' }, 500) },
    ])

    await waitFor(() => expect(container.querySelector('.error-text')).toHaveTextContent('seeds down'))
  })
})

describe('新建与编辑种子', () => {
  it('新建：提交解析后的 seedJson 并清空表单', async () => {
    const { http, container } = renderPage()
    await waitForLoaded()

    fireEvent.change(screen.getByPlaceholderText(i18n.t('seeds.namePlaceholder')), { target: { value: 'new seed' } })
    fireEvent.change(jsonArea(container), { target: { value: '{"a": 1}' } })
    fireEvent.change(screen.getByPlaceholderText(i18n.t('seeds.descriptionPlaceholder')), { target: { value: 'desc' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('common.save') }))

    await waitFor(() => expect(http.find('POST', '/api/v1/seeds')).toHaveLength(1))
    expect(http.last('POST', '/api/v1/seeds').body).toEqual({
      name: 'new seed',
      templateUri: TEMPLATE_URIS[2],
      seedJson: { a: 1 },
      description: 'desc',
    })
    await waitFor(() => expect(screen.getByPlaceholderText(i18n.t('seeds.namePlaceholder'))).toHaveValue(''))
    await waitFor(() => expect(http.find('GET', '/api/v1/seeds').length).toBeGreaterThan(1))
  })

  it('seedJson 非法时提示且不发请求', async () => {
    const { http, container } = renderPage()
    await waitForLoaded()

    fireEvent.change(jsonArea(container), { target: { value: '{bad' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('common.save') }))

    await waitFor(() =>
      expect(container.querySelector('.error-text')).toHaveTextContent(i18n.t('seeds.invalidSeedJson')),
    )
    expect(http.find('POST', '/api/v1/seeds')).toHaveLength(0)
  })

  it('编辑：回填 JSON 文本并用 PATCH 保存，可取消', async () => {
    const { http, container } = renderPage()
    await waitForLoaded()

    fireEvent.click(within(seedRow(container, 0)).getByRole('button', { name: i18n.t('common.edit') }))
    expect(screen.getByText(i18n.t('seeds.editSeed', { id: 1 }))).toBeInTheDocument()
    expect(screen.getByPlaceholderText(i18n.t('seeds.namePlaceholder'))).toHaveValue('seed one')
    expect(jsonArea(container).value).toContain('"csn": "INC-001"')

    fireEvent.click(screen.getByRole('button', { name: i18n.t('common.save') }))
    await waitFor(() => expect(http.find('PATCH', '/api/v1/seeds/1')).toHaveLength(1))
    expect(http.last('PATCH', '/api/v1/seeds/1').body).toMatchObject({
      name: 'seed one',
      seedJson: { incident: { csn: 'INC-001' } },
    })

    fireEvent.click(within(seedRow(container, 0)).getByRole('button', { name: i18n.t('common.edit') }))
    fireEvent.click(screen.getByRole('button', { name: i18n.t('common.cancel') }))
    expect(screen.getByText(i18n.t('seeds.newSeed'))).toBeInTheDocument()
    expect(screen.getByPlaceholderText(i18n.t('seeds.namePlaceholder'))).toHaveValue('')
  })

  it('保存失败展示错误', async () => {
    const { container } = renderPage(
      routes([{ method: 'POST', match: '/api/v1/seeds', reply: jsonResponse({ detail: 'seed rejected' }, 409) }]),
    )
    await waitForLoaded()

    fireEvent.change(screen.getByPlaceholderText(i18n.t('seeds.namePlaceholder')), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('common.save') }))

    await waitFor(() => expect(container.querySelector('.error-text')).toHaveTextContent('seed rejected'))
  })
})

describe('删除种子', () => {
  it('确认后删除并刷新', async () => {
    const { http, container } = renderPage()
    await waitForLoaded()

    fireEvent.click(within(seedRow(container, 0)).getByRole('button', { name: i18n.t('common.delete') }))

    await waitFor(() => expect(http.find('DELETE', '/api/v1/seeds/1')).toHaveLength(1))
    expect(confirm).toHaveBeenCalledWith(i18n.t('seeds.confirmDeleteSeed'))
    await waitFor(() => expect(http.find('GET', '/api/v1/seeds').length).toBeGreaterThan(1))
  })

  it('取消时什么都不做', async () => {
    const { http, container } = renderPage()
    await waitForLoaded()
    vi.mocked(confirm).mockReturnValue(false)

    fireEvent.click(within(seedRow(container, 0)).getByRole('button', { name: i18n.t('common.delete') }))

    expect(http.find('DELETE', '/api/v1/seeds/1')).toHaveLength(0)
  })
})

describe('导入变体', () => {
  function fileInput(container) {
    return container.querySelector('input[type="file"]')
  }

  it('未选择文件时提示', async () => {
    const { container } = renderPage()
    await waitForLoaded()

    fireEvent.click(screen.getByRole('button', { name: i18n.t('seeds.import') }))

    await waitFor(() =>
      expect(container.querySelector('.error-text')).toHaveTextContent(i18n.t('seeds.selectVariantsFile')),
    )
  })

  it('解析文件并带上种子/Agent/模板提交，成功后提示导入数量', async () => {
    const { http, container } = renderPage()
    await waitForLoaded()

    const file = new File([JSON.stringify({ variants: [{ a: 1 }, { b: 2 }] })], 'variants.json', {
      type: 'application/json',
    })
    fireEvent.change(fileInput(container), { target: { files: [file] } })

    const seedSelect = [...container.querySelectorAll('select')].find((select) =>
      [...select.options].some((option) => option.value === '1' && option.textContent === 'seed one'),
    )
    fireEvent.change(seedSelect, { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('seeds.import') }))

    await waitFor(() => expect(http.find('POST', '/api/v1/variants/import')).toHaveLength(1))
    expect(http.last('POST', '/api/v1/variants/import').body).toEqual({
      seedId: 1,
      agentId: 1,
      templateUri: TEMPLATE_URIS[2],
      variants: [{ a: 1 }, { b: 2 }],
    })
    expect(alert).toHaveBeenCalledWith(i18n.t('seeds.importSuccess', { imported: 2, firstSeq: 5 }))
    await waitFor(() => expect(http.find('GET', '/api/v1/variants').length).toBeGreaterThan(1))
  })

  it('文件内容不是 JSON 时提示导入失败', async () => {
    const { container } = renderPage()
    await waitForLoaded()

    const file = new File(['not json'], 'variants.json', { type: 'application/json' })
    fireEvent.change(fileInput(container), { target: { files: [file] } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('seeds.import') }))

    await waitFor(() => expect(container.querySelector('.error-text')).toBeInTheDocument())
    expect(container.querySelector('.error-text').textContent.length).toBeGreaterThan(0)
  })
})

describe('变体启停', () => {
  it('按相反状态提交并刷新列表', async () => {
    const { http, container } = renderPage()
    await waitForLoaded()

    fireEvent.click(within(variantRow(container, 0)).getByRole('button', { name: i18n.t('seeds.disable') }))

    await waitFor(() => expect(http.find('PATCH', '/api/v1/variants/11')).toHaveLength(1))
    expect(http.last('PATCH', '/api/v1/variants/11').body).toEqual({ enabled: false })
    await waitFor(() => expect(http.find('GET', '/api/v1/variants').length).toBeGreaterThan(1))
  })
})
