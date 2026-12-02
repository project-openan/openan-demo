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

// 保护的行为：用户列表的加载、创建（成功后清空表单）、启用/禁用切换，以及错误提示。
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import i18n from '../src/i18n/index.js'
import UsersPage from '../src/pages/Users.jsx'
import { installFetchRoutes, jsonResponse } from './helpers/http.js'

const USERS = [
  { id: 1, username: 'admin', role: 'admin', enabled: true },
  { id: 2, username: 'bob', role: 'user', enabled: false },
]

function renderPage(routes) {
  const http = installFetchRoutes(
    routes || [
      { method: 'GET', match: '/api/v1/users', reply: jsonResponse(USERS) },
      { method: 'POST', match: '/api/v1/users', reply: jsonResponse({ id: 3 }) },
      { method: 'PATCH', match: '/api/v1/users/1', reply: jsonResponse({ ok: true }) },
      { method: 'PATCH', match: '/api/v1/users/2', reply: jsonResponse({ ok: true }) },
    ],
  )
  const view = render(
    <MemoryRouter>
      <UsersPage />
    </MemoryRouter>,
  )
  return { http, ...view }
}

function userRow(container, index) {
  return container.querySelectorAll('tbody tr')[index]
}

describe('用户管理', () => {
  it('展示用户列表与角色/启用徽标', async () => {
    const { container } = renderPage()

    await waitFor(() => expect(screen.getAllByText('admin').length).toBeGreaterThan(0))
    const adminRow = userRow(container, 0)
    expect(within(adminRow).getAllByText('admin').map((node) => node.className)).toContain('badge indigo')
    expect(within(adminRow).getByText(i18n.t('users.yes'))).toHaveClass('success')

    const bobRow = userRow(container, 1)
    expect(within(bobRow).getByText('user')).toHaveClass('neutral')
    expect(within(bobRow).getByText(i18n.t('users.no'))).toHaveClass('danger')
    expect(screen.getByText(i18n.t('users.createTitle'))).toBeInTheDocument()
  })

  it('创建用户后清空表单并刷新列表', async () => {
    const { http, container } = renderPage()

    await waitFor(() => expect(screen.getAllByText('admin').length).toBeGreaterThan(0))
    const nameInput = screen.getByPlaceholderText(i18n.t('users.username'))
    const passwordInput = screen.getByPlaceholderText(i18n.t('users.password'))
    fireEvent.change(nameInput, { target: { value: 'carol' } })
    fireEvent.change(passwordInput, { target: { value: 'pw' } })
    fireEvent.change(container.querySelector('select'), { target: { value: 'admin' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('users.create') }))

    await waitFor(() => expect(http.find('POST', '/api/v1/users')).toHaveLength(1))
    expect(http.last('POST', '/api/v1/users').body).toEqual({ username: 'carol', password: 'pw', role: 'admin' })
    await waitFor(() => expect(nameInput).toHaveValue(''))
    expect(passwordInput).toHaveValue('')
    await waitFor(() => expect(http.find('GET', '/api/v1/users').length).toBeGreaterThan(1))
  })

  it('创建失败展示错误', async () => {
    const { container } = renderPage([
      { method: 'GET', match: '/api/v1/users', reply: jsonResponse(USERS) },
      { method: 'POST', match: '/api/v1/users', reply: jsonResponse({ detail: 'user exists' }, 409) },
    ])

    await waitFor(() => expect(screen.getAllByText('admin').length).toBeGreaterThan(0))
    fireEvent.click(screen.getByRole('button', { name: i18n.t('users.create') }))

    await waitFor(() => expect(container.querySelector('.error-text')).toHaveTextContent('user exists'))
  })

  it('加载失败展示错误', async () => {
    const { container } = renderPage([
      { method: 'GET', match: '/api/v1/users', reply: jsonResponse({ detail: 'users down' }, 500) },
    ])

    await waitFor(() => expect(container.querySelector('.error-text')).toHaveTextContent('users down'))
  })

  it('启停用户按相反状态提交并刷新', async () => {
    const { http, container } = renderPage()

    await waitFor(() => expect(screen.getAllByText('admin').length).toBeGreaterThan(0))
    fireEvent.click(within(userRow(container, 0)).getByRole('button', { name: i18n.t('users.disable') }))

    await waitFor(() => expect(http.find('PATCH', '/api/v1/users/1')).toHaveLength(1))
    expect(http.last('PATCH', '/api/v1/users/1').body).toEqual({ enabled: false })
    await waitFor(() => expect(http.find('GET', '/api/v1/users').length).toBeGreaterThan(1))

    fireEvent.click(within(userRow(container, 1)).getByRole('button', { name: i18n.t('users.enable') }))

    await waitFor(() => expect(http.find('PATCH', '/api/v1/users/2')).toHaveLength(1))
    expect(http.last('PATCH', '/api/v1/users/2').body).toEqual({ enabled: true })
  })
})
