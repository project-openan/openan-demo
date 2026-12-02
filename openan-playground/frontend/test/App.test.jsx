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

// 保护的行为：路由守卫（未登录跳登录页）、未知路径回落首页、页面路由表可达，
// 以及全局主题切换按钮。
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import i18n from '../src/i18n/index.js'
import { setToken } from '../src/api.js'
import App from '../src/App.jsx'
import { installFetchRoutes } from './helpers/http.js'

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

describe('路由守卫', () => {
  it('未登录访问受保护页面时跳到登录页', async () => {
    installFetchRoutes([])
    renderAt('/dataset')

    expect(await screen.findByText(i18n.t('login.title'))).toBeInTheDocument()
    expect(screen.queryByText(i18n.t('dataset.subtitle'))).not.toBeInTheDocument()
  })

  it('已登录可进入受保护页面', async () => {
    setToken('token')
    installFetchRoutes([])
    renderAt('/settings')

    expect(await screen.findByText(i18n.t('settingsUrls.title'))).toBeInTheDocument()
  })

  it('未知路径回落到首页调测台', async () => {
    setToken('token')
    installFetchRoutes([])
    renderAt('/no-such-page')

    expect(await screen.findByText(i18n.t('console.subtitle'))).toBeInTheDocument()
  })
})

describe('主题切换按钮', () => {
  it('点击后在深浅之间切换并持久化', async () => {
    installFetchRoutes([])
    renderAt('/login')
    await screen.findByText(i18n.t('login.title'))

    const button = screen.getByTitle(i18n.t('header.toLight'))
    fireEvent.click(button)

    await waitFor(() => expect(document.documentElement.getAttribute('data-theme')).toBe('light'))
    expect(localStorage.getItem('openan-debug-theme')).toBe('light')
    expect(screen.getByTitle(i18n.t('header.toDark'))).toBeInTheDocument()
  })
})
