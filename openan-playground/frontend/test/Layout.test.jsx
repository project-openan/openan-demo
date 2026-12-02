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

// 保护的行为：应用骨架的导航、设置下拉（含管理员入口）、语言与主题切换、登出，
// 以及路由变化时自动收起下拉菜单。
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import i18n from '../src/i18n/index.js'
import { getToken, setToken } from '../src/api.js'
import Layout from '../src/Layout.jsx'

function tokenWith(payload) {
  return `h.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.s`
}

function LocationProbe() {
  const location = useLocation()
  return <span data-testid="pathname">{location.pathname}</span>
}

function renderLayout() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Layout>
        <div>page content</div>
      </Layout>
      <LocationProbe />
    </MemoryRouter>,
  )
}

function stubLocation() {
  const location = { href: '/' }
  Object.defineProperty(window, 'location', { configurable: true, writable: true, value: location })
  return location
}

describe('导航与用户信息', () => {
  it('渲染品牌、导航链接与未登录用户占位', () => {
    renderLayout()

    expect(screen.getByText('OpenAN Playground')).toBeInTheDocument()
    expect(screen.getByText(i18n.t('brand.subtitle'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('nav.registry'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('nav.a2at'))).toBeInTheDocument()
    expect(screen.getByText(`${i18n.t('header.notLoggedIn')} · -`)).toBeInTheDocument()
    expect(screen.getByText('page content')).toBeInTheDocument()
  })

  it('从 token 中展示用户名与角色', () => {
    setToken(tokenWith({ sub: 'alice', role: 'admin' }))
    renderLayout()

    expect(screen.getByText('alice · admin')).toBeInTheDocument()
  })

  it('设置下拉打开后管理员可见用户管理入口，非管理员不可见', () => {
    setToken(tokenWith({ sub: 'alice', role: 'admin' }))
    const { unmount } = renderLayout()

    fireEvent.click(screen.getByRole('button', { name: new RegExp(i18n.t('nav.settings')) }))
    expect(screen.getByText(i18n.t('nav.users'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('nav.seeds'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('nav.urls'))).toBeInTheDocument()
    unmount()

    localStorage.clear()
    setToken(tokenWith({ sub: 'bob', role: 'viewer' }))
    renderLayout()
    fireEvent.click(screen.getByRole('button', { name: new RegExp(i18n.t('nav.settings')) }))
    expect(screen.queryByText(i18n.t('nav.users'))).not.toBeInTheDocument()
  })

  it('点击导航后路由变化并收起下拉', async () => {
    renderLayout()
    const toggle = screen.getByRole('button', { name: new RegExp(i18n.t('nav.settings')) })

    fireEvent.click(toggle)
    expect(toggle.closest('.nav-dropdown')).toHaveClass('open')

    fireEvent.click(screen.getByText(i18n.t('nav.seeds')))

    await waitFor(() => expect(screen.getByTestId('pathname')).toHaveTextContent('/seeds'))
    expect(toggle.closest('.nav-dropdown')).not.toHaveClass('open')
  })
})

describe('语言与主题', () => {
  it('语言开关切换 i18n 并记住选择', async () => {
    renderLayout()

    expect(screen.getByRole('button', { name: '中' })).toHaveClass('active')
    fireEvent.click(screen.getByRole('button', { name: 'EN' }))

    await waitFor(() => expect(i18n.language).toBe('en'))
    expect(localStorage.getItem('openan-debug-lang')).toBe('en')
    expect(screen.getByRole('button', { name: 'EN' })).toHaveClass('active')

    fireEvent.click(screen.getByRole('button', { name: '中' }))
    await waitFor(() => expect(i18n.language).toBe('zh'))
  })

  it('主题按钮在深浅之间切换并写入 localStorage', () => {
    renderLayout()
    const button = screen.getByTitle(i18n.t('header.toLight'))

    fireEvent.click(button)

    expect(localStorage.getItem('openan-debug-theme')).toBe('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(screen.getByTitle(i18n.t('header.toDark'))).toBeInTheDocument()
  })
})

describe('登出', () => {
  it('点击登出清空 token 并回到部署基路径', () => {
    setToken('some-token')
    const location = stubLocation()
    renderLayout()

    fireEvent.click(screen.getByTitle(i18n.t('header.logout')))

    expect(getToken()).toBe('')
    expect(location.href).toBe(import.meta.env.BASE_URL)
  })
})
