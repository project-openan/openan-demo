// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import LoginPage from '../../src/pages/Login.jsx'
import { getToken } from '../../src/api.js'
import { installServer, response } from '../helpers.js'

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<div>控制台首页</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('LoginPage', () => {
  it('renders the login form', () => {
    renderLogin()

    expect(screen.getByText('OpenAN-Debug 登录')).toBeInTheDocument()
    expect(screen.getByText('A2A-T 联调打桩调试台')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('用户名')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('密码')).toHaveAttribute('type', 'password')
    expect(screen.getByRole('button', { name: '登录' })).toBeInTheDocument()
  })

  it('posts the credentials, stores the token and navigates to the console', async () => {
    const { calls } = installServer(() => response({ token: 'jwt-token', username: 'admin', role: 'admin' }))
    const user = userEvent.setup()
    renderLogin()

    await user.type(screen.getByPlaceholderText('用户名'), 'admin')
    await user.type(screen.getByPlaceholderText('密码'), 's3cret')
    await user.click(screen.getByRole('button', { name: '登录' }))

    expect(await screen.findByText('控制台首页')).toBeInTheDocument()
    expect(calls[0]).toMatchObject({
      path: '/debug/api/v1/auth/login',
      method: 'POST',
      body: { username: 'admin', password: 's3cret' },
    })
    expect(getToken()).toBe('jwt-token')
  })

  it('shows the failure detail returned by the login API', async () => {
    installServer(() => response({ detail: '用户名或密码错误' }, 401))
    const user = userEvent.setup()
    renderLogin()

    await user.type(screen.getByPlaceholderText('用户名'), 'admin')
    await user.type(screen.getByPlaceholderText('密码'), 'bad')
    await user.click(screen.getByRole('button', { name: '登录' }))

    expect(await screen.findByText('用户名或密码错误')).toBeInTheDocument()
    expect(getToken()).toBe('')
  })

  it('falls back to 登录失败 when the error carries no message', async () => {
    installServer(() => new Error(''))
    const user = userEvent.setup()
    renderLogin()

    await user.click(screen.getByRole('button', { name: '登录' }))

    expect(await screen.findByText('登录失败')).toBeInTheDocument()
  })

  it('submits the form through the enter key as well', async () => {
    const { calls } = installServer(() => response({ token: 'jwt-token' }))
    renderLogin()

    fireEvent.change(screen.getByPlaceholderText('用户名'), { target: { value: 'admin' } })
    fireEvent.change(screen.getByPlaceholderText('密码'), { target: { value: 'pw' } })
    fireEvent.submit(screen.getByRole('button', { name: '登录' }).closest('form'))

    await waitFor(() => expect(calls).toHaveLength(1))
  })
})
