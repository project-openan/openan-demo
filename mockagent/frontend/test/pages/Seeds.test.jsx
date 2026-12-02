// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import SeedsPage from '../../src/pages/Seeds.jsx'
import { ADMIN, installServer, renderWithRouter, response, setJwt } from '../helpers.js'

const SEED = {
  id: 1,
  templateUri: 'Notification-T/network-layer/subscribe-incident/v1',
  name: '订阅事件样本',
  description: '内置演示数据',
  variantCount: 1,
  seedJson: { faultManagement: { csn: 'INC-001' } },
}

const VARIANTS = [
  { id: 1, seedId: 1, agentId: 3, templateUri: SEED.templateUri, variantJson: { csn: 'INC-002' }, enabled: true, source: 'import', seq: 0 },
  { id: 2, seedId: 1, templateUri: SEED.templateUri, variantJson: { csn: 'INC-003' }, enabled: false, source: 'manual', seq: 1 },
]

const AGENTS = [
  { id: 2, name: '默认 Agent', enabled: true, isDefault: true, layer: 'service', networkDomain: null },
  { id: 3, name: '无线网络 Agent', enabled: true, isDefault: false, layer: 'network', networkDomain: 'wireless' },
  { id: 4, name: '停用 Agent', enabled: false, isDefault: false, layer: 'service', networkDomain: null },
]

function seedsServer(overrides = {}) {
  return installServer((call) => {
    const key = `${call.method} ${call.path.split('?')[0]}`
    if (overrides[key]) return overrides[key](call)
    if (key === 'GET /debug/api/v1/seeds') return response([SEED])
    if (key === 'GET /debug/api/v1/variants') return response(VARIANTS)
    if (key === 'GET /debug/api/v1/agents') return response(AGENTS)
    if (key === 'POST /debug/api/v1/seeds') return response({ ...SEED, id: 2 })
    if (key === 'PATCH /debug/api/v1/seeds/1') return response({ ok: true })
    if (key === 'DELETE /debug/api/v1/seeds/1') return response({ ok: true })
    if (key === 'POST /debug/api/v1/variants/import') return response({ imported: 3, firstSeq: 10 })
    if (key === 'PATCH /debug/api/v1/variants/1') return response({ ok: true })
    throw new Error(`unexpected request: ${key}`)
  })
}

async function renderSeeds(options = {}) {
  const server = seedsServer(options.overrides)
  const utils = renderWithRouter(<SeedsPage />, { route: '/seeds' })
  // 种子名同时出现在列表行与导入表单的种子下拉里
  await screen.findAllByText(SEED.name)
  return { ...utils, ...server }
}

// jsdom 的 File 未实现 Blob.text()，导入用例补一个文本读取能力
function variantsFile(content) {
  const file = new File([content], 'variants.json', { type: 'application/json' })
  file.text = async () => content
  return file
}

const seedTextarea = () => document.querySelector('textarea')
const importFileInput = () => document.querySelector('input[type="file"]')

function fillDraft({ name = '新种子', json = '{"a":1}', description = '说明' } = {}) {
  fireEvent.change(screen.getByPlaceholderText('名称'), { target: { value: name } })
  fireEvent.change(seedTextarea(), { target: { value: json } })
  fireEvent.change(screen.getByPlaceholderText('描述'), { target: { value: description } })
}

describe('SeedsPage loading', () => {
  it('renders the seed table and the variant pool', async () => {
    setJwt(ADMIN)
    await renderSeeds()

    expect(screen.getByText('种子数据管理')).toBeInTheDocument()
    expect(screen.getAllByText(SEED.name).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('内置演示数据')).toBeInTheDocument()
    expect(screen.getAllByText('无线网络 Agent').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('启用').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('停用').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('manual')).toBeInTheDocument()
    expect(document.querySelector('td .json')).toHaveTextContent('"csn": "INC-002"')
  })

  it('preselects the default agent for the import form', async () => {
    setJwt(ADMIN)
    await renderSeeds()

    const agentSelect = screen.getAllByRole('combobox')[1]
    expect(agentSelect).toHaveValue('2')
    // 停用的 Agent 不出现在导入目标里
    expect(within(agentSelect).queryByText('停用 Agent')).toBeNull()
  })

  it('falls back to the first enabled agent when none is flagged as default', async () => {
    setJwt(ADMIN)
    await renderSeeds({
      overrides: {
        'GET /debug/api/v1/agents': () => response([
          { id: 7, name: '无线网络 Agent', enabled: true, isDefault: false },
          { id: 8, name: '第二个 Agent', enabled: true, isDefault: false },
        ]),
      },
    })

    expect(screen.getAllByRole('combobox')[1]).toHaveValue('7')
  })

  it('reports a load failure', async () => {
    setJwt(ADMIN)
    installServer(() => response({ detail: 'seeds unavailable' }, 500))
    renderWithRouter(<SeedsPage />, { route: '/seeds' })

    expect(await screen.findByText('seeds unavailable')).toBeInTheDocument()
  })
})

describe('SeedsPage seed editing', () => {
  it('creates a seed with the parsed JSON payload', async () => {
    setJwt(ADMIN)
    const { calls } = await renderSeeds()

    fillDraft({ name: '光模块告警', json: '{"csn":"OPT-9"}', description: '光模块' })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(calls.filter((call) => call.method === 'POST' && call.path === '/debug/api/v1/seeds')).toHaveLength(1))
    const post = calls.find((call) => call.method === 'POST' && call.path === '/debug/api/v1/seeds')
    expect(post.body).toEqual({
      name: '光模块告警',
      templateUri: SEED.templateUri,
      seedJson: { csn: 'OPT-9' },
      description: '光模块',
    })
    await waitFor(() => expect(screen.getByPlaceholderText('名称')).toHaveValue(''))
  })

  it('treats an empty seed body as an empty object', async () => {
    setJwt(ADMIN)
    const { calls } = await renderSeeds()

    fireEvent.change(screen.getByPlaceholderText('名称'), { target: { value: '空种子' } })
    fireEvent.change(seedTextarea(), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(calls.some((call) => call.method === 'POST' && call.path === '/debug/api/v1/seeds')).toBe(true))
    expect(calls.find((call) => call.method === 'POST' && call.path === '/debug/api/v1/seeds').body.seedJson).toEqual({})
  })

  it('rejects a seed body that is not valid JSON without calling the API', async () => {
    setJwt(ADMIN)
    const { calls } = await renderSeeds()

    fireEvent.change(screen.getByPlaceholderText('名称'), { target: { value: '坏种子' } })
    fireEvent.change(seedTextarea(), { target: { value: '{bad' } })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText('种子 JSON 不合法')).toBeInTheDocument()
    expect(calls.some((call) => call.method === 'POST' && call.path === '/debug/api/v1/seeds')).toBe(false)
  })

  it('surfaces a create failure', async () => {
    setJwt(ADMIN)
    await renderSeeds({ overrides: { 'POST /debug/api/v1/seeds': () => response({ detail: '名称重复' }, 409) } })

    fillDraft()
    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText('名称重复')).toBeInTheDocument()
  })

  it('loads a seed into the form for editing and saves it with PATCH', async () => {
    setJwt(ADMIN)
    const { calls } = await renderSeeds()

    fireEvent.click(screen.getByRole('button', { name: '编辑' }))

    expect(screen.getByText('编辑种子 #1')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('名称')).toHaveValue(SEED.name)
    expect(seedTextarea().value).toBe(JSON.stringify(SEED.seedJson, null, 2))

    fireEvent.change(screen.getByPlaceholderText('名称'), { target: { value: '改名后的种子' } })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH' && call.path === '/debug/api/v1/seeds/1')).toBe(true))
    expect(calls.find((call) => call.method === 'PATCH').body.name).toBe('改名后的种子')
    await waitFor(() => expect(screen.getByText('新建种子')).toBeInTheDocument())
  })

  it('abandons an edit through the cancel button', async () => {
    setJwt(ADMIN)
    await renderSeeds()

    fireEvent.click(screen.getByRole('button', { name: '编辑' }))
    fireEvent.click(screen.getByRole('button', { name: '取消' }))

    expect(screen.getByText('新建种子')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('名称')).toHaveValue('')
  })

  it('deletes a seed after confirmation and reloads the list', async () => {
    setJwt(ADMIN)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { calls } = await renderSeeds()

    fireEvent.click(screen.getByRole('button', { name: '删除' }))

    expect(confirm).toHaveBeenCalledWith('删除该种子？')
    await waitFor(() => expect(calls.some((call) => call.method === 'DELETE' && call.path === '/debug/api/v1/seeds/1')).toBe(true))
    await waitFor(() => expect(calls.filter((call) => call.method === 'GET' && call.path === '/debug/api/v1/seeds')).toHaveLength(2))
  })

  it('skips deletion when the confirmation is dismissed', async () => {
    setJwt(ADMIN)
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { calls } = await renderSeeds()

    fireEvent.click(screen.getByRole('button', { name: '删除' }))

    expect(calls.some((call) => call.method === 'DELETE')).toBe(false)
  })
})

describe('SeedsPage variant import', () => {
  it('requires a file before importing', async () => {
    setJwt(ADMIN)
    const { calls } = await renderSeeds()

    fireEvent.click(screen.getByRole('button', { name: '导入' }))

    expect(await screen.findByText('请选择 variants.json 文件')).toBeInTheDocument()
    expect(calls.some((call) => call.path === '/debug/api/v1/variants/import')).toBe(false)
  })

  it('imports the variants of the chosen file and reports the result', async () => {
    setJwt(ADMIN)
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const { calls } = await renderSeeds()

    const file = variantsFile(JSON.stringify({ templateUri: 'X', variants: [{ a: 1 }, { a: 2 }] }))
    fireEvent.change(importFileInput(), { target: { files: [file] } })
    fireEvent.click(screen.getByRole('button', { name: '导入' }))

    await waitFor(() => expect(alert).toHaveBeenCalledWith('导入成功：3 条，起始 seq=10'))
    const post = calls.find((call) => call.path === '/debug/api/v1/variants/import')
    expect(post.body).toEqual({
      seedId: null,
      agentId: 2,
      templateUri: SEED.templateUri,
      variants: [{ a: 1 }, { a: 2 }],
    })
  })

  it('accepts a bare array of variants and binds the chosen seed', async () => {
    setJwt(ADMIN)
    vi.spyOn(window, 'alert').mockImplementation(() => {})
    const { calls } = await renderSeeds()

    fireEvent.change(screen.getAllByRole('combobox')[2], { target: { value: '1' } })
    const file = variantsFile('[{"a":1}]')
    fireEvent.change(importFileInput(), { target: { files: [file] } })
    fireEvent.click(screen.getByRole('button', { name: '导入' }))

    await waitFor(() => expect(calls.some((call) => call.path === '/debug/api/v1/variants/import')).toBe(true))
    expect(calls.find((call) => call.path === '/debug/api/v1/variants/import').body).toMatchObject({
      seedId: 1,
      variants: [{ a: 1 }],
    })
  })

  it('surfaces an import failure', async () => {
    setJwt(ADMIN)
    await renderSeeds({
      overrides: { 'POST /debug/api/v1/variants/import': () => response({ detail: '不支持的变体格式' }, 422) },
    })

    const file = variantsFile('{"variants":[]}')
    fireEvent.change(importFileInput(), { target: { files: [file] } })
    fireEvent.click(screen.getByRole('button', { name: '导入' }))

    expect(await screen.findByText('不支持的变体格式')).toBeInTheDocument()
  })

  it('toggles a variant and reloads the pool', async () => {
    setJwt(ADMIN)
    const { calls } = await renderSeeds()

    fireEvent.click(screen.getAllByRole('button', { name: '停用' })[0])

    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH' && call.path === '/debug/api/v1/variants/1')).toBe(true))
    expect(calls.find((call) => call.path === '/debug/api/v1/variants/1').body).toEqual({ enabled: false })
  })
})
