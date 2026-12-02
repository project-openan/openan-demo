// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

// 入口文件：把 App 挂到 #root，并以 /debug 作为 BrowserRouter basename。
import { act, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

describe('main entry', () => {
  it('mounts the app into #root and, without a token, lands on the login page', async () => {
    document.body.innerHTML = '<div id="root"></div>'

    await act(async () => {
      await import('../src/main.jsx')
    })

    expect(await screen.findByText('OpenAN-Debug 登录')).toBeInTheDocument()
    expect(document.getElementById('root')).toHaveTextContent('A2A-T 联调打桩调试台')
  })
})
