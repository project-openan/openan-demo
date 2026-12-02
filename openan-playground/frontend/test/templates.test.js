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

// 保护的行为：messageId 生成（安全/非安全上下文/无 crypto 三种环境）、
// 以及按模板族拼装示例 SendMessageRequest 报文。
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  EXTENSION_URIS,
  PLACEHOLDER_PROMPT,
  TEMPLATE_URIS,
  buildExampleRequest,
  uuid,
} from '../src/templates.js'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('模板与扩展常量', () => {
  it('模板 URI 覆盖四类协议且 Negotiation-T 有 7 条', () => {
    const families = new Set(TEMPLATE_URIS.map((uri) => uri.split('/')[0]))
    expect([...families].sort()).toEqual(['Authorization-T', 'Negotiation-T', 'Notification-T', 'Task-T'])
    expect(TEMPLATE_URIS.filter((uri) => uri.startsWith('Negotiation-T/'))).toHaveLength(7)
    expect(Object.keys(EXTENSION_URIS).sort()).toEqual([...families].sort())
  })
})

describe('uuid', () => {
  it('安全上下文优先使用 crypto.randomUUID', () => {
    const randomUUID = vi.fn(() => '11111111-2222-4333-8444-555555555555')
    vi.stubGlobal('crypto', { randomUUID })

    expect(uuid()).toBe('11111111-2222-4333-8444-555555555555')
    expect(randomUUID).toHaveBeenCalledTimes(1)
  })

  it('无 randomUUID 时用 getRandomValues 生成 v4 UUID', () => {
    vi.stubGlobal('crypto', {
      getRandomValues: (bytes) => {
        for (let i = 0; i < bytes.length; i += 1) bytes[i] = 0xff
        return bytes
      },
    })

    // byte6 高 4 位置 4（版本），byte8 高 2 位置 10（variant），其余保持 0xff
    expect(uuid()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff')
  })

  it('完全没有 crypto 时仍能生成 UUID', () => {
    vi.stubGlobal('crypto', undefined)
    vi.spyOn(Math, 'random').mockReturnValue(0)

    const value = uuid()
    expect(value).toBe('00000000-0000-4000-8000-000000000000')
    expect(value).toMatch(UUID_RE)
  })
})

describe('buildExampleRequest', () => {
  it('Task-T 模板把 prompt 放进对应扩展字段，parts 使用传入文本', () => {
    const request = buildExampleRequest('Task-T/network-layer/private-line-complaint/v1', '渲染后的 prompt', '任务文本')

    expect(request.message.role).toBe('ROLE_USER')
    expect(request.message.parts).toEqual([{ text: '任务文本' }])
    expect(request.message.messageId).toMatch(UUID_RE)
    expect(request.message.metadata).toEqual({
      templateUri: 'Task-T/network-layer/private-line-complaint/v1',
      [EXTENSION_URIS['Task-T']]: '渲染后的 prompt',
    })
  })

  it('未提供 prompt 时写入占位文案', () => {
    const request = buildExampleRequest('Notification-T/network-layer/subscribe-incident/v1', '', '')

    expect(request.message.metadata[EXTENSION_URIS['Notification-T']]).toBe(PLACEHOLDER_PROMPT)
    expect(request.message.parts).toEqual([{ text: 'debug request' }])
  })

  it('Negotiation-T 模板不带扩展字段', () => {
    const request = buildExampleRequest('Negotiation-T/target-negotiation/propose/v1', 'ignored', 'negotiate')

    expect(request.message.metadata).toEqual({ templateUri: 'Negotiation-T/target-negotiation/propose/v1' })
    expect(request.message.parts).toEqual([{ text: 'negotiate' }])
  })
})
