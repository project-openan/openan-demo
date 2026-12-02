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

// 保护的行为：服务地址设置的读取/保存/失败提示，管理员可编辑、普通用户只读，
// 以及“已保存”提示 3 秒后自动消失。
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import i18n from '../src/i18n/index.js'
import { setToken } from '../src/api.js'
import SettingsUrlsPage from '../src/pages/SettingsUrls.jsx'
import { installFetchRoutes, jsonResponse } from './helpers/http.js'

const URLS = {
  registryUrl: 'http://registry:9004',
  orchestrationUrl: 'http://orchestration:9005',
  executionHostUrl: 'http://execution:9006',
  ontologyUrl: 'http://ontology:9007',
}

function tokenWith(payload) {
  return `h.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.s`
}

function renderPage(routes) {
  const http = installFetchRoutes(
    routes || [
      { method: 'GET', match: '/api/v1/settings/service-urls', reply: jsonResponse(URLS) },
      { method: 'PUT', match: '/api/v1/settings/service-urls', reply: (request) => jsonResponse(request.body) },
    ],
  )
  const view = render(
    <MemoryRouter>
      <SettingsUrlsPage />
    </MemoryRouter>,
  )
  return { http, ...view }
}

function urlInputs(container) {
  return [...container.querySelectorAll('.filters input')]
}

describe('服务地址设置', () => {
  it('管理员可编辑四个地址，保存成功后提示 3 秒后消失', async () => {
    setToken(tokenWith({ sub: 'alice', role: 'admin' }))
    // shouldAdvanceTime 让 waitFor 的轮询照常工作，同时可手动跳到 3 秒后
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { http, container } = renderPage()

    await waitFor(() => expect(urlInputs(container)[0]).toHaveValue(URLS.registryUrl))
    expect(screen.getByText(i18n.t('settingsUrls.registry'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('settingsUrls.desc'))).toBeInTheDocument()
    expect(urlInputs(container)[0]).toBeEnabled()

    fireEvent.change(urlInputs(container)[0], { target: { value: 'http://new-registry:9004' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('common.save') }))

    await waitFor(() => expect(http.find('PUT', '/api/v1/settings/service-urls')).toHaveLength(1))
    expect(http.last('PUT', '/api/v1/settings/service-urls').body.registryUrl).toBe('http://new-registry:9004')
    await waitFor(() => expect(container.querySelector('.success-text')).toHaveTextContent(i18n.t('settingsUrls.saveSuccess')))

    await act(async () => {
      vi.advanceTimersByTime(3000)
    })
    expect(container.querySelector('.success-text')).not.toBeInTheDocument()
  })

  it('保存失败展示后端原因', async () => {
    setToken(tokenWith({ sub: 'alice', role: 'admin' }))
    const { container } = renderPage([
      { method: 'GET', match: '/api/v1/settings/service-urls', reply: jsonResponse(URLS) },
      { method: 'PUT', match: '/api/v1/settings/service-urls', reply: jsonResponse({ detail: 'save down' }, 500) },
    ])

    await waitFor(() => expect(urlInputs(container)[0]).toHaveValue(URLS.registryUrl))
    fireEvent.click(screen.getByRole('button', { name: i18n.t('common.save') }))

    await waitFor(() => expect(container.querySelector('.error-text')).toHaveTextContent('save down'))
  })

  it('读取失败展示后端原因', async () => {
    setToken(tokenWith({ sub: 'alice', role: 'admin' }))
    const { container } = renderPage([
      { method: 'GET', match: '/api/v1/settings/service-urls', reply: jsonResponse({ detail: 'load down' }, 500) },
    ])

    await waitFor(() => expect(container.querySelector('.error-text')).toHaveTextContent('load down'))
  })

  it('非管理员只读：输入禁用、无保存按钮、提示仅管理员可改', async () => {
    setToken(tokenWith({ sub: 'bob', role: 'viewer' }))
    const { container } = renderPage()

    await waitFor(() => expect(urlInputs(container)[0]).toHaveValue(URLS.registryUrl))
    expect(urlInputs(container)[0]).toBeDisabled()
    expect(screen.getByText(i18n.t('settingsUrls.adminOnly'))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: i18n.t('common.save') })).not.toBeInTheDocument()
  })
})
