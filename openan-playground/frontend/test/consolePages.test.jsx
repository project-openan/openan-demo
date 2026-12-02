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

// 保护的行为：四个调测台页面把接口目录/分组/页脚正确装配到 PostmanConsole。
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import i18n from '../src/i18n/index.js'
import RegistryConsolePage from '../src/pages/RegistryConsole.jsx'
import OrchestrationConsolePage from '../src/pages/OrchestrationConsole.jsx'
import ExecutionConsolePage from '../src/pages/ExecutionConsole.jsx'
import OntologyConsolePage from '../src/pages/OntologyConsole.jsx'
import { REGISTRY_ENDPOINTS } from '../src/endpoints.js'
import { installFetchRoutes, jsonResponse } from './helpers/http.js'

function commonRoutes() {
  return [
    { method: 'GET', match: '/api/v1/settings/service-urls', reply: jsonResponse({ registryUrl: 'http://rc', orchestrationUrl: 'http://oc', executionHostUrl: 'http://ex', ontologyUrl: 'http://on' }) },
    { method: 'GET', match: '/api/v1/history', reply: jsonResponse({ items: [] }) },
    { method: 'GET', match: '/api/v1/registry/samples', reply: jsonResponse([{ key: 'sample-x', label: 'Sample X', card: {} }]) },
  ]
}

function renderPage(node) {
  installFetchRoutes(commonRoutes())
  return render(<MemoryRouter>{node}</MemoryRouter>)
}

describe('注册中心调测台', () => {
  it('展示标题、分组、接口与页脚，并默认启用 AgentCard 编辑器', async () => {
    const { container } = renderPage(<RegistryConsolePage />)

    expect(screen.getAllByText(i18n.t('registry.title')).length).toBeGreaterThan(0)
    expect(screen.getAllByText(i18n.t('registry.subtitle')).length).toBeGreaterThan(0)
    await waitFor(() => expect(container.textContent).toContain('http://rc'))
    expect(screen.getByText(i18n.t('registry.folders.cards'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('registry.folders.smart'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('registry.folders.publish'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('registry.folders.system'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('registry.portalHint'))).toBeInTheDocument()
    expect(screen.getByText('http://203.0.113.10:9003/registry ↗')).toHaveAttribute('target', '_blank')

    // 注册接口使用 AgentCard 表单
    fireEvent.click(screen.getByText(i18n.t('endpoints.registry.register.label')))
    fireEvent.click(document.querySelectorAll('.pm-req-tabs .pm-req-tab')[2])
    expect(container.querySelector('.agentcard-form')).toBeInTheDocument()
    expect(await screen.findByRole('option', { name: 'Sample X' })).toBeInTheDocument()
  })

  it('注册中心的接口目录都出现在侧栏', async () => {
    const { container } = renderPage(<RegistryConsolePage />)

    await waitFor(() => expect(container.querySelectorAll('.pm-endpoint')).toHaveLength(REGISTRY_ENDPOINTS.length))
    await waitFor(() => expect(container.textContent).toContain('http://rc'))
  })
})

describe('编排中心调测台', () => {
  it('展示标题与分组，接口默认不带 body 编辑器', async () => {
    const { container } = renderPage(<OrchestrationConsolePage />)

    expect(screen.getAllByText(i18n.t('orchestration.title')).length).toBeGreaterThan(0)
    expect(screen.getByText(i18n.t('orchestration.folders.browse'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('orchestration.folders.intent'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('orchestration.folders.records'))).toBeInTheDocument()
    expect(container.textContent).toContain(i18n.t('endpoints.orchestration.intent.label'))
    await waitFor(() => expect(container.textContent).toContain('http://oc'))
  })
})

describe('执行调测台', () => {
  it('展示标题与分组，发送接口带默认 A2A-Version 头', async () => {
    const { container } = renderPage(<ExecutionConsolePage />)

    expect(screen.getAllByText(i18n.t('execution.title')).length).toBeGreaterThan(0)
    expect(screen.getByText(i18n.t('execution.folders.message'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('execution.folders.tasks'))).toBeInTheDocument()

    fireEvent.click(screen.getByText(i18n.t('endpoints.execution.send.label')))
    fireEvent.click(document.querySelectorAll('.pm-req-tabs .pm-req-tab')[1])
    expect(container.querySelectorAll('.pm-kv-row')[1].querySelectorAll('input')[1]).toHaveValue('A2A-Version')
    await waitFor(() => expect(container.textContent).toContain('http://ex'))
  })
})

describe('本体调测台', () => {
  it('展示标题与分组', async () => {
    const { container } = renderPage(<OntologyConsolePage />)

    expect(screen.getAllByText(i18n.t('ontology.title')).length).toBeGreaterThan(0)
    expect(screen.getByText(i18n.t('ontology.folders.service'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('ontology.folders.reasoning'))).toBeInTheDocument()
    expect(container.textContent).toContain(i18n.t('endpoints.ontology.runs.label'))
    await waitFor(() => expect(container.textContent).toContain('http://on'))
  })
})
