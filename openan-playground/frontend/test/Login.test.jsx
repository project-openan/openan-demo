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

// 保护的行为：登录成功写入 token 并跳转首页、失败展示后端原因、语言切换。
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import i18n from '../src/i18n/index.js'
import { getToken } from '../src/api.js'
import LoginPage from '../src/pages/Login.jsx'
import { installFetchRoutes, jsonResponse } from './helpers/http.js'

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<div>home page</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('登录页', () => {
  it('渲染标题与表单', () => {
    renderLogin()

    expect(screen.getByText(i18n.t('login.title'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('login.subtitle'))).toBeInTheDocument()
    expect(screen.getByPlaceholderText(i18n.t('login.username'))).toBeInTheDocument()
    expect(screen.getByPlaceholderText(i18n.t('login.password'))).toHaveAttribute('type', 'password')
    expect(screen.getByRole('button', { name: i18n.t('login.submit') })).toBeInTheDocument()
  })

  it('登录成功保存 token 并跳转首页', async () => {
    const http = installFetchRoutes([
      {
        method: 'POST',
        match: '/api/v1/auth/login',
        reply: jsonResponse({ token: 'jwt-from-server', username: 'admin', role: 'admin' }),
      },
    ])
    renderLogin()

    fireEvent.change(screen.getByPlaceholderText(i18n.t('login.username')), { target: { value: 'admin' } })
    fireEvent.change(screen.getByPlaceholderText(i18n.t('login.password')), { target: { value: 'secret' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('login.submit') }))

    await waitFor(() => expect(screen.getByText('home page')).toBeInTheDocument())
    expect(http.last('POST', '/api/v1/auth/login').body).toEqual({ username: 'admin', password: 'secret' })
    expect(getToken()).toBe('jwt-from-server')
  })

  it('登录失败展示后端错误且不跳转', async () => {
    installFetchRoutes([
      { method: 'POST', match: '/api/v1/auth/login', reply: jsonResponse({ detail: 'invalid credentials' }, 401) },
    ])
    const { container } = renderLogin()

    fireEvent.change(screen.getByPlaceholderText(i18n.t('login.username')), { target: { value: 'admin' } })
    fireEvent.change(screen.getByPlaceholderText(i18n.t('login.password')), { target: { value: 'bad' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('login.submit') }))

    await waitFor(() => expect(container.querySelector('.error-text')).toHaveTextContent('invalid credentials'))
    expect(screen.queryByText('home page')).not.toBeInTheDocument()
    expect(getToken()).toBe('')
  })

  it('登录页内可切换语言', async () => {
    renderLogin()

    fireEvent.click(screen.getByRole('button', { name: 'EN' }))
    await waitFor(() => expect(i18n.language).toBe('en'))
    expect(localStorage.getItem('openan-debug-lang')).toBe('en')

    fireEvent.click(screen.getByRole('button', { name: '中' }))
    await waitFor(() => expect(i18n.language).toBe('zh'))
  })
})
