// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import SettingsUrlsPage from '../../src/pages/SettingsUrls.jsx'
import { ADMIN, OPERATOR, installServer, renderWithRouter, response, setJwt } from '../helpers.js'

const URLS = {
  registryUrl: 'http://rc:5000',
  orchestrationUrl: 'http://oc:5001',
  executionHostUrl: 'http://a2a:9100',
  ontologyUrl: 'http://ot:8787',
}

function urlsServer(overrides = {}) {
  return installServer((call) => {
    if (call.path === '/debug/api/v1/settings/service-urls') {
      if (call.method === 'PUT') return overrides.put ? overrides.put(call) : response({ ...URLS, ...call.body })
      return response(URLS)
    }
    throw new Error(`unexpected request: ${call.method} ${call.path}`)
  })
}

const urlInputs = () => screen.getAllByPlaceholderText('例如 http://127.0.0.1:8080')

describe('SettingsUrlsPage', () => {
  it('loads the four service urls into editable fields for admins', async () => {
    setJwt(ADMIN)
    urlsServer()
    renderWithRouter(<SettingsUrlsPage />, { route: '/settings' })

    await waitFor(() => expect(urlInputs()[0]).toHaveValue('http://rc:5000'))
    expect(urlInputs()[1]).toHaveValue('http://oc:5001')
    expect(urlInputs()[2]).toHaveValue('http://a2a:9100')
    expect(urlInputs()[3]).toHaveValue('http://ot:8787')
    expect(screen.getByRole('button', { name: '保存' })).toBeEnabled()
    expect(screen.getByText(/配置各目标服务的 Base URL/)).toBeInTheDocument()
  })

  it('shows a load error when the settings call fails', async () => {
    setJwt(ADMIN)
    installServer(() => response({ detail: 'settings unavailable' }, 500))
    renderWithRouter(<SettingsUrlsPage />, { route: '/settings' })

    expect(await screen.findByText('settings unavailable')).toBeInTheDocument()
  })

  it('disables editing for non-admin accounts', async () => {
    setJwt(OPERATOR)
    urlsServer()
    renderWithRouter(<SettingsUrlsPage />, { route: '/settings' })

    await waitFor(() => expect(urlInputs()[0]).toHaveValue('http://rc:5000'))
    expect(urlInputs()[0]).toBeDisabled()
    expect(screen.getByText('仅管理员可修改服务地址')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '保存' })).toBeNull()
  })

  it('saves the edited urls and reports success', async () => {
    setJwt(ADMIN)
    const { calls } = urlsServer()
    renderWithRouter(<SettingsUrlsPage />, { route: '/settings' })
    await waitFor(() => expect(urlInputs()[0]).toHaveValue('http://rc:5000'))

    fireEvent.change(urlInputs()[0], { target: { value: 'http://127.0.0.1:9004/rc' } })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText('保存成功')).toBeInTheDocument()
    const put = calls.find((call) => call.method === 'PUT')
    expect(put.body).toMatchObject({ registryUrl: 'http://127.0.0.1:9004/rc', orchestrationUrl: 'http://oc:5001' })
  })

  it('hides the success hint again after three seconds', async () => {
    setJwt(ADMIN)
    urlsServer()
    renderWithRouter(<SettingsUrlsPage />, { route: '/settings' })
    await waitFor(() => expect(urlInputs()[0]).toHaveValue('http://rc:5000'))

    // 3 秒自动隐藏的定时器必须在假时钟生效后再创建，否则不受 advanceTimersByTime 控制
    vi.useFakeTimers()
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    await act(async () => {
      for (let i = 0; i < 10; i += 1) await Promise.resolve()
    })
    expect(screen.getByText('保存成功')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(3000)
    })

    expect(screen.queryByText('保存成功')).toBeNull()
  })

  it('surfaces a save failure and keeps the form usable', async () => {
    setJwt(ADMIN)
    urlsServer({ put: () => response({ detail: 'read-only instance' }, 403) })
    renderWithRouter(<SettingsUrlsPage />, { route: '/settings' })
    await waitFor(() => expect(urlInputs()[0]).toHaveValue('http://rc:5000'))

    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText('read-only instance')).toBeInTheDocument()
    expect(screen.queryByText('保存成功')).toBeNull()
    expect(screen.getByRole('button', { name: '保存' })).toBeEnabled()
  })
})
