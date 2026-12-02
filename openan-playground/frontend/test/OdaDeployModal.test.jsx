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

// 保护的行为：ODA Canvas 部署弹窗的配置读取/保存（含已保存 token 不回传）、
// 一键部署范围与结果日志、连通性自检、状态页与卸载，以及各类失败的提示。
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import i18n from '../src/i18n/index.js'
import OdaDeployModal from '../src/pages/OdaDeployModal.jsx'
import { installFetchRoutes, jsonResponse } from './helpers/http.js'

const CONFIG = {
  apiServer: 'https://1.2.3.4:6443',
  namespace: 'openan',
  image: 'registry.example.com/openan/mockagent:1.0.0',
  publicUrl: 'https://mockagent.example.com',
  insecureTLS: false,
  jwtSecret: '',
  adminPassword: '',
  storageSize: '2Gi',
  componentId: 'TMFC900',
  apiVersion: 'v1beta3',
  datasetSearch: true,
  stubFallback: false,
  selectedAgents: ['inst-2'],
}

const AGENTS = [
  { id: 'inst-1', name: 'Mock A', port: 9001 },
  { id: 'inst-2', name: 'Mock B', port: 9002 },
]

const STATUS = {
  component: { deploymentStatus: 'complete' },
  service: { exists: true, clusterIP: '10.0.0.12' },
  selectedAgents: [{ name: 'Mock B' }],
  pods: [
    { name: 'mockagent-0', phase: 'Running', ready: true, restarts: 1, image: 'mockagent:1.0.0' },
    { name: 'mockagent-1', phase: 'Pending', ready: false, restarts: 0, image: 'mockagent:1.0.0' },
  ],
}

const DEPLOY_OK = {
  results: [
    { ok: true, kind: 'Component', name: 'openan-mockagent', status: 201 },
    { ok: false, kind: 'Service', name: 'openan-mockagent', status: 500, detail: 'quota exceeded' },
  ],
}

function routes(extra = []) {
  return [
    ...extra,
    { method: 'GET', match: '/console/oda/config', reply: jsonResponse({ config: CONFIG, hasToken: true }) },
    { method: 'GET', match: '/console/oda/agents', reply: jsonResponse({ agents: AGENTS }) },
    { method: 'PUT', match: '/console/oda/config', reply: jsonResponse({ ok: true }) },
    { method: 'POST', match: '/console/oda/deploy', reply: jsonResponse(DEPLOY_OK) },
    { method: 'GET', match: '/console/oda/status', reply: jsonResponse(STATUS) },
    { method: 'POST', match: '/console/oda/test-connection', reply: jsonResponse({ k8sVersion: 'v1.30.1', componentCrd: true, versions: ['v1beta3'], namespaceReachable: true }) },
    { method: 'POST', match: '/console/oda/undeploy', reply: jsonResponse({ results: [{ ok: true, kind: 'Component', name: 'openan-mockagent', status: 200 }] }) },
  ]
}

function renderModal(props = {}) {
  return render(<OdaDeployModal initialAgents={[]} onClose={vi.fn()} {...props} />)
}

function fieldByLabel(container, labelText) {
  const label = [...container.querySelectorAll('label')].find((node) => node.textContent.includes(labelText))
  return label?.querySelector('input, select')
}

async function mountModal(props = {}, httpRoutes = routes()) {
  const http = installFetchRoutes(httpRoutes)
  const view = renderModal(props)
  await waitFor(() => expect(fieldByLabel(view.container, i18n.t('oda.field.apiServer'))).toHaveValue(CONFIG.apiServer))
  return { http, ...view }
}

function deployTabButton() {
  return screen.getByRole('button', { name: i18n.t('oda.tab.deploy') })
}

function statusTabButton() {
  return screen.getByRole('button', { name: i18n.t('oda.tab.status') })
}

describe('配置加载与展示', () => {
  it('加载配置填充表单，已保存 token 只显示徽标不显示明文', async () => {
    const { container } = await mountModal()

    expect(fieldByLabel(container, i18n.t('oda.field.namespace'))).toHaveValue('openan')
    expect(fieldByLabel(container, i18n.t('oda.field.image'))).toHaveValue(CONFIG.image)
    expect(fieldByLabel(container, i18n.t('oda.field.publicUrl'))).toHaveValue(CONFIG.publicUrl)
    expect(fieldByLabel(container, i18n.t('oda.field.token'))).toHaveValue('')
    expect(screen.getByText(i18n.t('oda.saved'))).toBeInTheDocument()
    expect(fieldByLabel(container, i18n.t('oda.field.insecureTLS'))).not.toBeChecked()
    expect(screen.getByText(i18n.t('oda.scope.builtinAlways'))).toBeInTheDocument()
    // 配置里的 selectedAgents 会展示为范围徽标
    await waitFor(() => expect(screen.getByText('Mock B :9002')).toBeInTheDocument())
  })

  it('initialAgents 覆盖配置范围并反映到部署按钮文案', async () => {
    const { container } = await mountModal({ initialAgents: ['inst-1', 'inst-2'] })

    await waitFor(() => expect(screen.getByText('Mock A :9001')).toBeInTheDocument())
    expect(screen.getByText('Mock B :9002')).toBeInTheDocument()
    expect(screen.getByText(i18n.t('oda.deployTargets', { num: 2, total: 4 }))).toBeInTheDocument()
    expect(container.textContent).toContain(i18n.t('oda.action.deployOneClick', { num: 3 }))
  })

  it('未选智能体时提示只部署内置 Agent', async () => {
    await mountModal({}, routes([{ method: 'GET', match: '/console/oda/config', reply: jsonResponse({ config: { ...CONFIG, selectedAgents: [] }, hasToken: false }) }]))

    expect(screen.getByText(i18n.t('oda.scope.builtinOnly'))).toBeInTheDocument()
    expect(screen.queryByText(i18n.t('oda.saved'))).not.toBeInTheDocument()
    expect(screen.getByText(i18n.t('oda.deployTargets', { num: 0, total: 2 }))).toBeInTheDocument()
  })

  it('配置加载失败展示错误消息', async () => {
    installFetchRoutes([
      { method: 'GET', match: '/console/oda/config', reply: jsonResponse({ detail: 'config down' }, 500) },
      { method: 'GET', match: '/console/oda/agents', reply: jsonResponse({ agents: [] }) },
    ])
    const { container } = renderModal()

    await waitFor(() =>
      expect(container.textContent).toContain(i18n.t('oda.msg.loadConfigFailed', { name: 'config down' })),
    )
  })
})

describe('配置保存', () => {
  it('保存时先 PUT 配置再回读，成功后提示并保留已保存 token', async () => {
    const { http, container } = await mountModal()

    fireEvent.change(fieldByLabel(container, i18n.t('oda.field.namespace')), { target: { value: 'other-ns' } })
    fireEvent.click(fieldByLabel(container, i18n.t('oda.field.insecureTLS')))
    fireEvent.click(screen.getByRole('button', { name: i18n.t('oda.action.saveConfig') }))

    await waitFor(() => expect(container.textContent).toContain(i18n.t('oda.msg.configSaved')))
    const put = http.last('PUT', '/console/oda/config')
    expect(put.body.namespace).toBe('other-ns')
    expect(put.body.insecureTLS).toBe(true)
    expect(put.body.token).toBe('')
  })

  it('输入新 token 时按原值提交', async () => {
    const { http, container } = await mountModal()

    fireEvent.change(fieldByLabel(container, i18n.t('oda.field.token')), { target: { value: 'new-token' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('oda.action.saveConfig') }))

    await waitFor(() => expect(http.find('PUT', '/console/oda/config')).toHaveLength(1))
    expect(http.last('PUT', '/console/oda/config').body.token).toBe('new-token')
  })

  it('保存失败展示错误且按钮恢复', async () => {
    const { container } = await mountModal(
      {},
      routes([{ method: 'PUT', match: '/console/oda/config', reply: jsonResponse({ detail: 'save down' }, 500) }]),
    )

    fireEvent.click(screen.getByRole('button', { name: i18n.t('oda.action.saveConfig') }))

    await waitFor(() =>
      expect(container.querySelector('.error-text').textContent).toBe(
        i18n.t('oda.msg.saveFailed', { name: 'save down' }),
      ),
    )
    expect(screen.getByRole('button', { name: i18n.t('oda.action.saveConfig') })).toBeEnabled()
  })
})

describe('一键部署与卸载', () => {
  it('部署先保存配置（带范围）再调用部署接口，结果日志与状态页联动', async () => {
    const { http, container } = await mountModal({ initialAgents: ['inst-1'] })

    await waitFor(() => expect(screen.getByText('Mock A :9001')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: new RegExp(i18n.t('oda.action.deployOneClick', { num: 2 })) }))

    await waitFor(() => expect(http.find('POST', '/console/oda/deploy')).toHaveLength(1))
    expect(http.last('PUT', '/console/oda/config').body.selectedAgents).toEqual(['inst-1'])
    await waitFor(() => expect(http.find('GET', '/console/oda/status')).toHaveLength(1))

    // 切到状态页并展示部署日志
    await waitFor(() => expect(container.textContent).toContain('✓ Component/openan-mockagent'))
    expect(container.textContent).toContain('quota exceeded')
    expect(container.textContent).toContain(i18n.t('oda.status.portForwardHint', { name: 'openan' }))
  })

  it('部署失败展示错误消息', async () => {
    const { container } = await mountModal(
      {},
      routes([{ method: 'POST', match: '/console/oda/deploy', reply: jsonResponse({ detail: 'deploy down' }, 500) }]),
    )

    fireEvent.click(screen.getByRole('button', { name: new RegExp(i18n.t('oda.action.deployOneClick', { num: 2 })) }))

    await waitFor(() =>
      expect(container.querySelector('.error-text').textContent).toBe(
        i18n.t('oda.msg.deployFailed', { name: 'deploy down' }),
      ),
    )
  })

  it('卸载后刷新状态并展示删除日志', async () => {
    const { http, container } = await mountModal()
    fireEvent.click(statusTabButton())
    await waitFor(() => expect(http.find('GET', '/console/oda/status')).toHaveLength(1))

    fireEvent.click(screen.getByRole('button', { name: i18n.t('oda.action.undeploy') }))

    await waitFor(() => expect(http.find('POST', '/console/oda/undeploy')).toHaveLength(1))
    await waitFor(() => expect(container.textContent).toContain('Component/openan-mockagent'))
    expect(http.find('GET', '/console/oda/status').length).toBeGreaterThan(1)
  })

  it('卸载失败展示带动作名的错误', async () => {
    const { container } = await mountModal(
      {},
      routes([{ method: 'POST', match: '/console/oda/undeploy', reply: jsonResponse({ detail: 'undeploy down' }, 500) }]),
    )
    fireEvent.click(statusTabButton())
    const undeployButton = screen.getByRole('button', { name: i18n.t('oda.action.undeploy') })
    await waitFor(() => expect(undeployButton).toBeEnabled())
    fireEvent.click(undeployButton)

    await waitFor(() =>
      expect(container.querySelector('.error-text').textContent).toBe(
        i18n.t('oda.msg.actionFailed', { name: i18n.t('oda.action.undeploy'), msg: 'undeploy down' }),
      ),
    )
  })
})

describe('连通性自检', () => {
  it('自检成功展示 k8s 版本、CRD 与命名空间可达', async () => {
    const { http, container } = await mountModal()

    fireEvent.click(screen.getByRole('button', { name: i18n.t('oda.action.test') }))

    await waitFor(() => expect(http.find('POST', '/console/oda/test-connection')).toHaveLength(1))
    await waitFor(() => expect(container.textContent).toContain('v1.30.1'))
    expect(container.textContent).toContain(i18n.t('oda.testResult.crdPresent', { name: 'v1beta3' }))
    expect(container.textContent).toContain(i18n.t('oda.testResult.reachable'))
  })

  it('CRD 缺失与命名空间不可达时给出红字原因', async () => {
    const { container } = await mountModal(
      {},
      routes([
        {
          method: 'POST',
          match: '/console/oda/test-connection',
          reply: jsonResponse({ componentCrd: false, namespaceReachable: false, namespaceError: 'forbidden' }),
        },
      ]),
    )

    fireEvent.click(screen.getByRole('button', { name: i18n.t('oda.action.test') }))

    await waitFor(() => expect(container.textContent).toContain(i18n.t('oda.testResult.crdMissing')))
    expect(container.textContent).toContain('forbidden')
  })

  it('自检失败展示动作错误', async () => {
    const { container } = await mountModal(
      {},
      routes([{ method: 'POST', match: '/console/oda/test-connection', reply: jsonResponse({ detail: 'tls handshake failed' }, 500) }]),
    )

    fireEvent.click(screen.getByRole('button', { name: i18n.t('oda.action.test') }))

    await waitFor(() =>
      expect(container.querySelector('.error-text').textContent).toBe(
        i18n.t('oda.msg.actionFailed', { name: i18n.t('oda.action.test'), msg: 'tls handshake failed' }),
      ),
    )
  })
})

describe('状态页', () => {
  it('展示组件/服务/Pod 明细与已部署智能体', async () => {
    const { http, container } = await mountModal()

    fireEvent.click(statusTabButton())
    await waitFor(() => expect(http.find('GET', '/console/oda/status')).toHaveLength(1))

    expect(container.textContent).toContain('complete')
    expect(container.textContent).toContain('10.0.0.12')
    expect(container.textContent).toContain(i18n.t('oda.status.deployedAgents', { name: 'Mock B' }))
    expect(container.textContent).toContain('Running')
    expect(container.textContent).toContain('Pending')
    expect(container.textContent).toContain('✓')
    expect(container.textContent).toContain('✗')
  })

  it('未创建/无 Pod/无已部署智能体时显示占位', async () => {
    const { container } = await mountModal(
      {},
      routes([
        {
          method: 'GET',
          match: '/console/oda/status',
          reply: jsonResponse({ component: {}, service: { exists: false }, pods: [], selectedAgents: [] }),
        },
      ]),
    )

    fireEvent.click(statusTabButton())

    await waitFor(() => expect(container.textContent).toContain(i18n.t('oda.status.unknown')))
    expect(container.textContent).toContain(i18n.t('oda.status.notCreated'))
    expect(container.textContent).toContain(i18n.t('oda.status.builtinAgentsOnly'))
    expect(container.textContent).toContain(i18n.t('oda.status.noPods'))
  })

  it('刷新按钮重新拉取状态', async () => {
    const { http } = await mountModal()
    fireEvent.click(statusTabButton())
    await waitFor(() => expect(http.find('GET', '/console/oda/status')).toHaveLength(1))

    fireEvent.click(screen.getByRole('button', { name: i18n.t('common.refresh') }))

    await waitFor(() => expect(http.find('GET', '/console/oda/status')).toHaveLength(2))
  })

  it('状态加载失败展示动作错误', async () => {
    const { container } = await mountModal(
      {},
      routes([{ method: 'GET', match: '/console/oda/status', reply: jsonResponse({ detail: 'status down' }, 500) }]),
    )

    fireEvent.click(statusTabButton())

    await waitFor(() =>
      expect(container.querySelector('.error-text').textContent).toBe(
        i18n.t('oda.msg.actionFailed', { name: i18n.t('oda.action.refreshStatus'), msg: 'status down' }),
      ),
    )
  })
})

describe('高级配置与弹窗交互', () => {
  it('高级参数修改后随保存提交', async () => {
    const { http, container } = await mountModal()

    fireEvent.change(fieldByLabel(container, i18n.t('oda.field.jwtSecret')), { target: { value: 'jwt-secret' } })
    fireEvent.change(fieldByLabel(container, i18n.t('oda.field.storageSize')), { target: { value: '5Gi' } })
    fireEvent.change(fieldByLabel(container, i18n.t('oda.field.componentId')), { target: { value: 'TMFC901' } })
    fireEvent.change(fieldByLabel(container, i18n.t('oda.field.apiVersion')), { target: { value: 'v1beta2' } })
    fireEvent.click(fieldByLabel(container, i18n.t('oda.field.stubFallback')))
    fireEvent.click(fieldByLabel(container, i18n.t('oda.scope.autoStart')))
    fireEvent.click(screen.getByRole('button', { name: i18n.t('oda.action.saveConfig') }))

    await waitFor(() => expect(http.find('PUT', '/console/oda/config')).toHaveLength(1))
    const body = http.last('PUT', '/console/oda/config').body
    expect(body).toMatchObject({
      jwtSecret: 'jwt-secret',
      storageSize: '5Gi',
      componentId: 'TMFC901',
      apiVersion: 'v1beta2',
      stubFallback: true,
      autoStart: true,
    })
  })

  it('点击遮罩关闭，点击弹窗主体不关闭', async () => {
    const onClose = vi.fn()
    const { container } = await mountModal({ onClose })

    fireEvent.click(container.querySelector('.modal-dialog'))
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(container.querySelector('.modal-overlay'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('页签切换回部署页仍保留配置', async () => {
    const { container } = await mountModal()

    fireEvent.click(statusTabButton())
    await waitFor(() => expect(container.textContent).toContain('complete'))

    fireEvent.click(deployTabButton())
    expect(fieldByLabel(container, i18n.t('oda.field.namespace'))).toHaveValue('openan')
  })
})
