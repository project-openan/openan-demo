// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import OdaDeployModal from '../../src/pages/OdaDeployModal.jsx'
import { installServer, renderWithRouter, response } from '../helpers.js'

const CONFIG = {
  apiServer: 'https://1.2.3.4:6443',
  token: '',
  namespace: 'components',
  insecureTLS: true,
  image: 'registry.example.com/openan/mockagent:1.0.0',
  publicUrl: '',
  jwtSecret: '',
  adminPassword: '',
  release: 'openan-mockagent',
  componentId: 'TMFC900',
  apiVersion: 'v1beta3',
  storageSize: '2Gi',
  datasetSearch: true,
  stubFallback: true,
  selectedAgents: [],
  autoStart: false,
}

const AGENTS = [
  { id: 'inst-1', name: '无线打桩实例', port: 9100 },
  { id: 'inst-2', name: '数通打桩实例', port: 9101 },
]

function odaServer(overrides = {}) {
  return installServer((call) => {
    const key = `${call.method} ${call.path.split('?')[0]}`
    if (overrides[key]) return overrides[key](call)
    if (key === 'GET /debug/api/v1/console/oda/config') return response({ config: CONFIG, hasToken: true })
    if (key === 'GET /debug/api/v1/console/oda/agents') return response({ agents: AGENTS })
    if (key === 'PUT /debug/api/v1/console/oda/config') return response({ ok: true })
    if (key === 'POST /debug/api/v1/console/oda/test-connection') {
      return response({ k8sVersion: 'v1.29.3', componentCrd: true, versions: ['v1beta3'], namespaceReachable: true })
    }
    if (key === 'POST /debug/api/v1/console/oda/deploy') {
      return response({
        results: [
          { ok: true, kind: 'Deployment', name: 'openan-mockagent', status: 200, detail: '' },
          { ok: false, kind: 'Component', name: 'openan-mockagent', status: 500, detail: 'crd missing' },
        ],
      })
    }
    if (key === 'POST /debug/api/v1/console/oda/undeploy') {
      return response({ results: [{ ok: true, kind: 'Secret', name: 'openan-mockagent', status: 200 }] })
    }
    if (key === 'GET /debug/api/v1/console/oda/status') {
      return response({
        component: { deploymentStatus: 'complete' },
        service: { exists: true, clusterIP: '10.96.0.10' },
        selectedAgents: [{ name: '无线打桩实例' }],
        pods: [{ name: 'openan-mockagent-core-0', phase: 'Running', ready: true, restarts: 0, image: 'registry/x:1' }],
      })
    }
    throw new Error(`unexpected request: ${key}`)
  })
}

async function renderModal(props = {}, options = {}) {
  const server = odaServer(options.overrides)
  const onClose = vi.fn()
  const utils = renderWithRouter(<OdaDeployModal onClose={onClose} {...props} />)
  await screen.findByDisplayValue('https://1.2.3.4:6443')
  return { ...utils, ...server, onClose }
}

const configPuts = (calls) => calls.filter((call) => call.method === 'PUT')
const inputByLabel = (label) => screen.getByLabelText(new RegExp(`^${label}`))

describe('OdaDeployModal configuration', () => {
  it('loads the saved configuration and reports the stored token', async () => {
    await renderModal()

    expect(screen.getByText('部署 MockAgent 到 ODA Canvas')).toBeInTheDocument()
    expect(inputByLabel('ServiceAccount Token')).toHaveValue('')
    expect(screen.getByText('已保存')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('已保存（留空保持不变）')).toBeInTheDocument()
    expect(inputByLabel('命名空间')).toHaveValue('components')
    expect(inputByLabel('MockAgent 镜像')).toHaveValue('registry.example.com/openan/mockagent:1.0.0')
    expect(screen.getByText('🚀 一键部署（1 个 Agent）')).toBeInTheDocument()
    expect(screen.getByText('仅内嵌默认 Agent（表格未勾选实例）')).toBeInTheDocument()
  })

  it('summarises the agents chosen in the instances table', async () => {
    await renderModal({ initialAgents: ['inst-1', 'inst-2'] })

    expect(screen.getByText('无线打桩实例 :9100')).toBeInTheDocument()
    expect(screen.getByText('数通打桩实例 :9101')).toBeInTheDocument()
    expect(screen.getByText('🚀 一键部署（3 个 Agent）')).toBeInTheDocument()
    expect(screen.getByText(/4 个 exposedAPIs/)).toBeInTheDocument()
  })

  it('saves the edited configuration, keeping the stored token when the field is empty', async () => {
    const { calls } = await renderModal()

    fireEvent.change(inputByLabel('API Server 地址'), { target: { value: 'https://5.6.7.8:6443' } })
    fireEvent.change(inputByLabel('命名空间'), { target: { value: 'openan' } })
    fireEvent.click(screen.getByRole('button', { name: '保存配置' }))

    expect(await screen.findByText('配置已保存')).toBeInTheDocument()
    const put = configPuts(calls)[0]
    expect(put.body).toMatchObject({ apiServer: 'https://5.6.7.8:6443', namespace: 'openan', token: '' })
  })

  it('sends a newly typed token instead of the stored one', async () => {
    const { calls } = await renderModal()

    fireEvent.change(inputByLabel('ServiceAccount Token'), { target: { value: 'fresh-token' } })
    fireEvent.click(screen.getByRole('button', { name: '保存配置' }))

    await screen.findByText('配置已保存')
    expect(configPuts(calls)[0].body.token).toBe('fresh-token')
  })

  it('toggles the boolean options', async () => {
    const { calls } = await renderModal()

    fireEvent.click(inputByLabel('跳过 TLS 证书校验'))
    fireEvent.click(screen.getByLabelText('部署后 Pod 内自动启动勾选实例'))
    fireEvent.click(screen.getByLabelText('数据集检索回包'))
    fireEvent.click(screen.getByLabelText('变体池兜底'))
    fireEvent.click(screen.getByRole('button', { name: '保存配置' }))

    await screen.findByText('配置已保存')
    expect(configPuts(calls)[0].body).toMatchObject({
      insecureTLS: false,
      autoStart: true,
      datasetSearch: false,
      stubFallback: false,
    })
  })

  it('persists the advanced options', async () => {
    const { calls } = await renderModal()

    fireEvent.change(inputByLabel('JWT 密钥'), { target: { value: 'x'.repeat(32) } })
    fireEvent.change(inputByLabel('控制台 admin 密码'), { target: { value: 'admin-pw' } })
    fireEvent.change(inputByLabel('存储容量'), { target: { value: '5Gi' } })
    fireEvent.change(inputByLabel('组件编号'), { target: { value: 'TMFC999' } })
    fireEvent.change(inputByLabel('组件规范版本'), { target: { value: 'v1beta2' } })
    fireEvent.click(screen.getByRole('button', { name: '保存配置' }))

    await screen.findByText('配置已保存')
    expect(configPuts(calls)[0].body).toMatchObject({
      jwtSecret: 'x'.repeat(32),
      adminPassword: 'admin-pw',
      storageSize: '5Gi',
      componentId: 'TMFC999',
      apiVersion: 'v1beta2',
    })
  })

  it('reports a failed save', async () => {
    await renderModal({}, { overrides: { 'PUT /debug/api/v1/console/oda/config': () => response({ detail: 'namespace forbidden' }, 403) } })

    fireEvent.click(screen.getByRole('button', { name: '保存配置' }))

    expect(await screen.findByText('保存失败：namespace forbidden')).toBeInTheDocument()
    expect(screen.getByText('保存失败：namespace forbidden')).toHaveClass('error-text')
  })

  it('shows a load failure message', async () => {
    installServer((call) => {
      if (call.path === '/debug/api/v1/console/oda/config') return response({ detail: 'no config' }, 500)
      if (call.path === '/debug/api/v1/console/oda/agents') return response({ agents: [] })
      throw new Error(`unexpected request: ${call.path}`)
    })
    renderWithRouter(<OdaDeployModal onClose={() => {}} />)

    expect(await screen.findByText('加载配置失败：no config')).toBeInTheDocument()
  })
})

describe('OdaDeployModal connection test', () => {
  it('renders the successful test result', async () => {
    const { calls } = await renderModal()

    fireEvent.click(screen.getByRole('button', { name: '测试连接' }))

    expect(await screen.findByText(/测试结果：K8s/)).toBeInTheDocument()
    expect(screen.getByText('v1.29.3')).toBeInTheDocument()
    expect(screen.getByText('存在（v1beta3）')).toBeInTheDocument()
    expect(screen.getByText('可达')).toBeInTheDocument()
    expect(calls.some((call) => call.path === '/debug/api/v1/console/oda/test-connection')).toBe(true)
  })

  it('marks a missing CRD and an unreachable namespace', async () => {
    await renderModal({}, {
      overrides: {
        'POST /debug/api/v1/console/oda/test-connection': () => response({
          componentCrd: false,
          namespaceReachable: false,
          namespaceError: 'forbidden',
        }),
      },
    })

    fireEvent.click(screen.getByRole('button', { name: '测试连接' }))

    expect(await screen.findByText('未安装')).toBeInTheDocument()
    expect(screen.getByText('forbidden')).toBeInTheDocument()
    expect(screen.getByText('?')).toBeInTheDocument()
  })

  it('reports a failed connection test', async () => {
    await renderModal({}, {
      overrides: { 'POST /debug/api/v1/console/oda/test-connection': () => response({ detail: 'dial tcp timeout' }, 504) },
    })

    fireEvent.click(screen.getByRole('button', { name: '测试连接' }))

    expect(await screen.findByText('测试连接失败：dial tcp timeout')).toBeInTheDocument()
  })
})

describe('OdaDeployModal deploy and status', () => {
  it('saves the scope, deploys, shows the log and switches to the status tab', async () => {
    const { calls } = await renderModal({ initialAgents: ['inst-1'] })

    fireEvent.click(screen.getByRole('button', { name: /一键部署/ }))

    expect(await screen.findByText(/✓ Deployment\/openan-mockagent\s+HTTP 200/)).toBeInTheDocument()
    expect(screen.getByText(/✗ Component\/openan-mockagent\s+HTTP 500\s+crd missing/)).toBeInTheDocument()

    expect(configPuts(calls)[0].body.selectedAgents).toEqual(['inst-1'])
    expect(await screen.findByText('Component：')).toBeInTheDocument()
    expect(screen.getByText('complete')).toBeInTheDocument()
    expect(screen.getByText('10.96.0.10')).toBeInTheDocument()
    expect(screen.getByText('已部署实例：无线打桩实例')).toBeInTheDocument()
    expect(screen.getByText('openan-mockagent-core-0')).toBeInTheDocument()
    expect(screen.getByText('Running')).toBeInTheDocument()
    expect(screen.getByText('✓')).toBeInTheDocument()
    expect(screen.getByText(/kubectl -n components port-forward/)).toBeInTheDocument()
  })

  it('reports a failed deploy', async () => {
    await renderModal({}, { overrides: { 'POST /debug/api/v1/console/oda/deploy': () => response({ detail: 'no cluster' }, 502) } })

    fireEvent.click(screen.getByRole('button', { name: /一键部署/ }))

    expect(await screen.findByText('一键部署失败：no cluster')).toBeInTheDocument()
  })

  it('refreshes the status tab and renders the empty state without pods', async () => {
    await renderModal({}, {
      overrides: {
        'GET /debug/api/v1/console/oda/status': () => response({
          component: {},
          service: { exists: false },
          selectedAgents: [],
          pods: [],
        }),
      },
    })

    fireEvent.click(screen.getByRole('button', { name: '部署状态' }))

    expect(await screen.findByText('未知')).toBeInTheDocument()
    expect(screen.getByText('未创建')).toBeInTheDocument()
    expect(screen.getByText('已部署实例：仅内嵌默认 Agent')).toBeInTheDocument()
    expect(screen.getByText('未发现 MockAgent Pod（尚未部署或仍在调度）')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '刷新' }))
    await waitFor(() => expect(screen.getByRole('button', { name: '刷新' })).toBeEnabled())
  })

  it('undeploys and prints the deleted resources', async () => {
    const { calls } = await renderModal()

    fireEvent.click(screen.getByRole('button', { name: '部署状态' }))
    await screen.findByText('Component：')
    fireEvent.click(screen.getByRole('button', { name: '卸载' }))

    expect(await screen.findByText(/✓ 删除 Secret\/openan-mockagent\s+HTTP 200/)).toBeInTheDocument()
    expect(calls.some((call) => call.path === '/debug/api/v1/console/oda/undeploy')).toBe(true)
  })

  it('reports a failed undeploy', async () => {
    await renderModal({}, { overrides: { 'POST /debug/api/v1/console/oda/undeploy': () => response({ detail: 'still bound' }, 409) } })

    fireEvent.click(screen.getByRole('button', { name: '部署状态' }))
    await screen.findByText('Component：')
    fireEvent.click(screen.getByRole('button', { name: '卸载' }))

    expect(await screen.findByText('卸载失败：still bound')).toBeInTheDocument()
  })

  it('closes through the header button and the overlay but not through the dialog', async () => {
    const { onClose, container } = await renderModal()

    fireEvent.click(container.querySelector('.modal-dialog'))
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '✕' }))
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.click(container.querySelector('.modal-overlay'))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
