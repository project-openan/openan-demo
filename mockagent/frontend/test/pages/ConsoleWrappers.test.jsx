// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

// 四个「调测台」页面本身只是 PostmanConsole 的装配层：
// 这里断言每个页面把自己那套 endpoint 目录、目标服务与页脚正确接到通用控制台上。
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ExecutionConsolePage from '../../src/pages/ExecutionConsole.jsx'
import OntologyConsolePage from '../../src/pages/OntologyConsole.jsx'
import OrchestrationConsolePage from '../../src/pages/OrchestrationConsole.jsx'
import RegistryConsolePage from '../../src/pages/RegistryConsole.jsx'
import { installServer, renderWithRouter, response } from '../helpers.js'

const TARGETS = {
  registryUrl: 'http://rc:5000',
  orchestrationUrl: 'http://oc:5001',
  executionHostUrl: 'http://a2a:9100',
  ontologyUrl: 'http://ot:8787',
}

function consoleServer(feature) {
  return installServer((call) => {
    if (call.path === '/debug/api/v1/settings/service-urls') return response(TARGETS)
    if (call.path === `/debug/api/v1/history?feature=${feature}&limit=100`) return response({ items: [] })
    throw new Error(`unexpected request: ${call.method} ${call.path}`)
  })
}

describe('console wrapper pages', () => {
  it('registry console exposes the registry endpoints and keeps the portal footer', async () => {
    consoleServer('registry')
    renderWithRouter(<RegistryConsolePage />)

    expect(screen.getAllByText('注册中心调测').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Agent 卡片注册 / 查询 / 语义匹配 / JWKS')).toBeInTheDocument()
    expect(await screen.findByTitle('http://rc:5000')).toBeInTheDocument()
    expect(screen.getByText('Agent 卡片管理')).toBeInTheDocument()
    expect(screen.getByText('查询 Agent 卡片列表')).toBeInTheDocument()
    expect(screen.getByText('发布审批（registered→published）')).toBeInTheDocument()

    const portal = screen.getByRole('link', { name: /http:\/\/203\.0\.113\.10:9003\/registry/ })
    expect(portal).toHaveAttribute('href', 'http://203.0.113.10:9003/registry')
    expect(portal).toHaveAttribute('target', '_blank')
  })

  it('orchestration console exposes the orchestration endpoints', async () => {
    consoleServer('orchestration')
    renderWithRouter(<OrchestrationConsolePage />)

    expect(screen.getAllByText('编排中心调测').length).toBeGreaterThanOrEqual(1)
    expect(await screen.findByTitle('http://oc:5001')).toBeInTheDocument()
    expect(screen.getByText('工作流与卡片')).toBeInTheDocument()
    expect(screen.getByText('意图生成 PSOP')).toBeInTheDocument()
    expect(screen.getByText('按 PSOP ID 执行（SSE）')).toBeInTheDocument()
  })

  it('execution console exposes the A2A message endpoints and the A2A-Version header default', async () => {
    consoleServer('execution')
    renderWithRouter(<ExecutionConsolePage />)

    expect(screen.getAllByText('执行中心调测').length).toBeGreaterThanOrEqual(1)
    expect(await screen.findByTitle('http://a2a:9100')).toBeInTheDocument()
    expect(screen.getByText('A2A 消息')).toBeInTheDocument()
    expect(screen.getByText('A2A 消息发送（SSE 流式）')).toBeInTheDocument()

    // 选中 first endpoint 后 Headers tab 应显示默认 A2A-Version
    await waitFor(() => expect(within(screen.getByRole('button', { name: /^Headers/ })).getByText('1')).toBeInTheDocument())
  })

  it('ontology console exposes the health and reasoning endpoints', async () => {
    consoleServer('ontology')
    renderWithRouter(<OntologyConsolePage />)

    expect(screen.getAllByText('本体服务调测').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('健康检查 / 本体推理（NDJSON 事件流）')).toBeInTheDocument()
    expect(await screen.findByTitle('http://ot:8787')).toBeInTheDocument()
    expect(screen.getByText('服务状态')).toBeInTheDocument()
    expect(screen.getByText('运行本体推理（NDJSON 事件流）')).toBeInTheDocument()
  })
})
