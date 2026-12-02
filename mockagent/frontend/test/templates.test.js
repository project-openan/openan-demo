// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest'
import {
  EXTENSION_URIS,
  PLACEHOLDER_PROMPT,
  TEMPLATE_URIS,
  buildExampleRequest,
  uuid,
} from '../src/templates.js'

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('template catalogue', () => {
  it('lists every A2A-T template family used by the console', () => {
    expect(TEMPLATE_URIS).toHaveLength(12)
    expect(TEMPLATE_URIS).toContain('Task-T/network-layer/private-line-complaint/v1')
    expect(TEMPLATE_URIS.every((uri) => /^(Task|Notification|Authorization|Negotiation)-T\//.test(uri))).toBe(true)
  })

  it('maps each family to its extension URI', () => {
    expect(Object.keys(EXTENSION_URIS)).toEqual(['Task-T', 'Notification-T', 'Authorization-T', 'Negotiation-T'])
    expect(EXTENSION_URIS['Task-T']).toBe('https://projects.tmforum.org/a2aproject/telecommunication/extensions/Task-T/v1')
  })
})

describe('uuid', () => {
  it('uses crypto.randomUUID when the browser exposes it', () => {
    vi.stubGlobal('crypto', { randomUUID: () => '11111111-2222-4333-8444-555555555555' })

    expect(uuid()).toBe('11111111-2222-4333-8444-555555555555')
  })

  it('builds a v4 UUID from crypto.getRandomValues on plain-HTTP pages', () => {
    vi.stubGlobal('crypto', {
      getRandomValues: (bytes) => {
        for (let i = 0; i < bytes.length; i += 1) bytes[i] = 0xab
        return bytes
      },
    })

    const value = uuid()

    expect(value).toMatch(UUID_V4_RE)
    expect(value).toBe('abababab-abab-4bab-abab-abababababab')
  })

  it('falls back to Math.random when the page has no Web Crypto at all', () => {
    vi.stubGlobal('crypto', undefined)
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5)

    const value = uuid()

    expect(value).toMatch(UUID_V4_RE)
    expect(random).toHaveBeenCalledTimes(16)
  })
})

describe('buildExampleRequest', () => {
  it('embeds the rendered prompt under the family extension key for Task-T templates', () => {
    const request = buildExampleRequest(TEMPLATE_URIS[0], '渲染后的 prompt', 'debug parts')

    expect(request.message.role).toBe('ROLE_USER')
    expect(request.message.parts).toEqual([{ text: 'debug parts' }])
    expect(request.message.metadata).toEqual({
      templateUri: TEMPLATE_URIS[0],
      [EXTENSION_URIS['Task-T']]: '渲染后的 prompt',
    })
    expect(request.message.messageId).toMatch(UUID_V4_RE)
  })

  it('uses the placeholder prompt when no rendered prompt was captured', () => {
    const request = buildExampleRequest(TEMPLATE_URIS[1], '', '')

    expect(request.message.metadata[EXTENSION_URIS['Task-T']]).toBe(PLACEHOLDER_PROMPT)
    expect(request.message.parts).toEqual([{ text: 'debug request' }])
  })

  it('omits the extension key for Negotiation-T templates (协商消息不带渲染 prompt)', () => {
    const negotiationUri = TEMPLATE_URIS.find((uri) => uri.startsWith('Negotiation-T/'))

    const request = buildExampleRequest(negotiationUri, 'should be ignored', 'parts')

    expect(request.message.metadata).toEqual({ templateUri: negotiationUri })
    expect(request.message.parts).toEqual([{ text: 'parts' }])
  })

  it('keys Notification-T prompts by the Notification-T extension URI', () => {
    const notificationUri = TEMPLATE_URIS.find((uri) => uri.startsWith('Notification-T/'))

    const request = buildExampleRequest(notificationUri, '订阅事件', '')

    expect(request.message.metadata[EXTENSION_URIS['Notification-T']]).toBe('订阅事件')
  })
})
