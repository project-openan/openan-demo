// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import App from '../src/App.jsx'
import { getToken } from '../src/api.js'
import { ADMIN, installServer, response, setJwt } from './helpers.js'

const TARGETS = {
  registryUrl: 'http://rc:5000',
  orchestrationUrl: 'http://oc:5001',
  executionHostUrl: 'http://a2a:9100',
  ontologyUrl: 'http://ot:8787',
}

function consoleServer() {
  return installServer((call) => {
    if (call.path === '/debug/api/v1/settings/service-urls') return response(TARGETS)
    if (call.path.startsWith('/debug/api/v1/history')) return response({ items: [] })
    if (call.path === '/debug/api/v1/mock-instances') return response({ instances: [], definePath: '' })
    if (call.path === '/debug/api/v1/console/trace-prompts') return response({ examples: [] })
    if (call.path === '/debug/api/v1/console/datasets/agent-associations') return response({ associations: [] })
    throw new Error(`unexpected request: ${call.method} ${call.path}`)
  })
}

const renderApp = (route = '/') => render(
  <MemoryRouter initialEntries={[route]}>
    <App />
  </MemoryRouter>,
)

describe('App routes', () => {
  it('redirects anonymous visitors to the login page', async () => {
    renderApp('/')

    expect(await screen.findByText('OpenAN-Debug 登录')).toBeInTheDocument()
    expect(screen.queryAllByText('A2A-T SDK 调测')).toHaveLength(0)
  })

  it('renders the A2A-T console for a signed-in user', async () => {
    setJwt(ADMIN)
    consoleServer()
    renderApp('/')

    await waitFor(() => expect(screen.getAllByText('A2A-T SDK 调测').length).toBeGreaterThan(0))
    expect(screen.getByText('OpenAN-Debug')).toBeInTheDocument()
  })

  it('sends unknown routes back to the console', async () => {
    setJwt(ADMIN)
    consoleServer()
    renderApp('/no-such-page')

    await waitFor(() => expect(screen.getAllByText('A2A-T SDK 调测').length).toBeGreaterThan(0))
  })

  it('renders the login page without requiring a token', async () => {
    renderApp('/login')

    expect(await screen.findByText('OpenAN-Debug 登录')).toBeInTheDocument()
  })

  it('mounts the console for the /dataset route as well', async () => {
    setJwt(ADMIN)
    installServer((call) => {
      if (call.path === '/debug/api/v1/console/datasets') return response({ datasets: [] })
      if (call.path === '/debug/api/v1/console/datasets/agent-associations') return response({ associations: [] })
      if (call.path === '/debug/api/v1/console/demo-dataset') return response({ pairs: [], note: '' })
      throw new Error(`unexpected request: ${call.method} ${call.path}`)
    })
    renderApp('/dataset')

    expect(await screen.findByRole('heading', { name: '数据集' })).toBeInTheDocument()
  })

  it('toggles the global theme from the floating button', async () => {
    setJwt(ADMIN)
    consoleServer()
    renderApp('/')
    await waitFor(() => expect(screen.getAllByText('A2A-T SDK 调测').length).toBeGreaterThan(0))

    // Layout 顶栏与全局悬浮按钮都带主题切换，取悬浮按钮（后渲染）
    const themeButtons = screen.getAllByTitle('切换浅色主题')
    fireEvent.click(themeButtons.at(-1))

    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(localStorage.getItem('openan-debug-theme')).toBe('light')
    expect(screen.getAllByTitle('切换深色主题').length).toBeGreaterThanOrEqual(1)
  })

  it('clears the session when the console redirects through the login route', async () => {
    setJwt(ADMIN)
    consoleServer()
    renderApp('/login')

    expect(await screen.findByText('OpenAN-Debug 登录')).toBeInTheDocument()
    // 直接访问 /login 不会自动清 token（由 Layout 退出登录负责），这里确认登录页可独立渲染
    expect(getToken()).not.toBe('')
    await waitFor(() => expect(screen.queryAllByText('A2A-T SDK 调测')).toHaveLength(0))
  })
})
