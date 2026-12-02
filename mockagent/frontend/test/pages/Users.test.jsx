// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import UsersPage from '../../src/pages/Users.jsx'
import { ADMIN, installServer, renderWithRouter, response, setJwt } from '../helpers.js'

const USERS = [
  { id: 1, username: 'admin', role: 'admin', enabled: true },
  { id: 2, username: 'guest', role: 'user', enabled: false },
]

function usersServer({ patch } = {}) {
  return installServer((call) => {
    if (call.path === '/debug/api/v1/users' && call.method === 'GET') return response(USERS)
    if (call.path === '/debug/api/v1/users' && call.method === 'POST') return response({ id: 3 })
    if (call.path.startsWith('/debug/api/v1/users/') && call.method === 'PATCH') {
      return patch ? patch(call) : response({ ok: true })
    }
    throw new Error(`unexpected request: ${call.method} ${call.path}`)
  })
}

// 用户名同时出现在用户名列与角色列（role=admin），按行结构取行
const rowFor = (username) => Array.from(document.querySelectorAll('tbody tr'))
  .find((row) => row.children[1].textContent === username)

describe('UsersPage', () => {
  it('lists users with role and enabled state', async () => {
    setJwt(ADMIN)
    usersServer()
    renderWithRouter(<UsersPage />, { route: '/users' })

    await screen.findByText('guest')
    expect(screen.getByText('用户管理')).toBeInTheDocument()
    expect(within(rowFor('admin')).getByText('是')).toHaveClass('success')
    expect(within(rowFor('guest')).getByText('否')).toHaveClass('danger')
    expect(within(rowFor('guest')).getByRole('button', { name: '启用' })).toBeInTheDocument()
  })

  it('reports a load failure', async () => {
    setJwt(ADMIN)
    installServer(() => response({ detail: 'users unavailable' }, 500))
    renderWithRouter(<UsersPage />, { route: '/users' })

    expect(await screen.findByText('users unavailable')).toBeInTheDocument()
  })

  it('creates a user with the chosen role and reloads the list', async () => {
    setJwt(ADMIN)
    const { calls } = usersServer()
    renderWithRouter(<UsersPage />, { route: '/users' })
    await screen.findByText('guest')

    fireEvent.change(screen.getByPlaceholderText('用户名'), { target: { value: 'operator' } })
    fireEvent.change(screen.getByPlaceholderText('密码（>=8位）'), { target: { value: 'password1' } })
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'admin' } })
    fireEvent.click(screen.getByRole('button', { name: '创建' }))

    await waitFor(() => expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1))
    expect(calls.find((call) => call.method === 'POST').body).toEqual({ username: 'operator', password: 'password1', role: 'admin' })
    await waitFor(() => expect(calls.filter((call) => call.method === 'GET')).toHaveLength(2))
    expect(screen.getByPlaceholderText('用户名')).toHaveValue('')
  })

  it('surfaces a create failure and keeps the draft', async () => {
    setJwt(ADMIN)
    installServer((call) => {
      if (call.path === '/debug/api/v1/users' && call.method === 'GET') return response(USERS)
      return response({ detail: '密码长度不足' }, 422)
    })
    renderWithRouter(<UsersPage />, { route: '/users' })
    await screen.findByText('guest')

    fireEvent.change(screen.getByPlaceholderText('用户名'), { target: { value: 'short' } })
    fireEvent.click(screen.getByRole('button', { name: '创建' }))

    expect(await screen.findByText('密码长度不足')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('用户名')).toHaveValue('short')
  })

  it('toggles a user and reloads the list', async () => {
    setJwt(ADMIN)
    const { calls } = usersServer()
    renderWithRouter(<UsersPage />, { route: '/users' })
    await screen.findByText('guest')

    fireEvent.click(within(rowFor('admin')).getByRole('button', { name: '禁用' }))

    await waitFor(() => expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(1))
    expect(calls.find((call) => call.method === 'PATCH').path).toBe('/debug/api/v1/users/1')
    expect(calls.find((call) => call.method === 'PATCH').body).toEqual({ enabled: false })
    await waitFor(() => expect(calls.filter((call) => call.method === 'GET')).toHaveLength(2))
  })
})
