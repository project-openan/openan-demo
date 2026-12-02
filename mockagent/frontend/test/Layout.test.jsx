// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import Layout from '../src/Layout.jsx'
import { getToken } from '../src/api.js'
import { ADMIN, OPERATOR, setJwt } from './helpers.js'

function renderLayout() {
  return render(
    <MemoryRouter initialEntries={['/registry']}>
      <Layout>
        <div>页面内容</div>
      </Layout>
    </MemoryRouter>,
  )
}

describe('Layout', () => {
  it('renders the brand, navigation and the child content', () => {
    setJwt(ADMIN)
    renderLayout()

    expect(screen.getByText('OpenAN-Debug')).toBeInTheDocument()
    expect(screen.getByText('A2A-T 联调打桩调试台')).toBeInTheDocument()
    expect(screen.getByText('注册中心调测')).toBeInTheDocument()
    expect(screen.getByText('编排中心调测')).toBeInTheDocument()
    expect(screen.getByText('执行中心调测')).toBeInTheDocument()
    expect(screen.getByText('A2A-T SDK 调测')).toBeInTheDocument()
    expect(screen.getByText('数据集')).toBeInTheDocument()
    expect(screen.getByText('本体调测')).toBeInTheDocument()
    expect(screen.getByText('MockAgent')).toBeInTheDocument()
    expect(screen.getByText('页面内容')).toBeInTheDocument()
  })

  it('shows the identity decoded from the JWT', () => {
    setJwt(ADMIN)
    renderLayout()

    expect(screen.getByText('admin · admin')).toBeInTheDocument()
  })

  it('shows a placeholder identity without a token', () => {
    renderLayout()

    expect(screen.getByText('未登录 · -')).toBeInTheDocument()
  })

  it('opens the settings menu with the admin-only user entry', () => {
    setJwt(ADMIN)
    renderLayout()

    expect(screen.queryByText('种子/变体')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /设置/ }))

    expect(screen.getByText('种子/变体')).toBeInTheDocument()
    expect(screen.getByText('服务地址')).toBeInTheDocument()
    expect(screen.getByText('用户管理')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /设置/ }))
    expect(screen.queryByText('种子/变体')).toBeNull()
  })

  it('hides the user management entry for non-admin accounts', () => {
    setJwt(OPERATOR)
    renderLayout()

    fireEvent.click(screen.getByRole('button', { name: /设置/ }))

    expect(screen.getByText('种子/变体')).toBeInTheDocument()
    expect(screen.queryByText('用户管理')).toBeNull()
  })

  it('closes the settings menu after navigating to another page', () => {
    setJwt(ADMIN)
    renderLayout()

    fireEvent.click(screen.getByRole('button', { name: /设置/ }))
    fireEvent.click(screen.getByText('种子/变体'))

    expect(screen.queryByText('服务地址')).toBeNull()
  })

  it('toggles the theme and reflects the current theme in the button title', () => {
    setJwt(ADMIN)
    renderLayout()

    expect(screen.getByTitle('切换浅色主题')).toBeInTheDocument()

    fireEvent.click(screen.getByTitle('切换浅色主题'))

    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(localStorage.getItem('openan-debug-theme')).toBe('light')
    expect(screen.getByTitle('切换深色主题')).toBeInTheDocument()
  })

  it('logs out by clearing the token', () => {
    setJwt(ADMIN)
    renderLayout()

    fireEvent.click(screen.getByTitle('退出登录'))

    expect(getToken()).toBe('')
  })
})
