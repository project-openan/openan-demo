// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest'
import { readJwtPayload } from '../src/jwt.js'
import { setToken } from '../src/api.js'

function encodeSegment(value) {
  return Buffer.from(JSON.stringify(value), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function tokenWithPayload(payload) {
  return `${encodeSegment({ alg: 'HS256', typ: 'JWT' })}.${encodeSegment(payload)}.signature`
}

describe('readJwtPayload', () => {
  it('decodes the payload segment of the stored JWT', () => {
    setToken(tokenWithPayload({ sub: 'admin', role: 'admin', exp: 1893456000 }))

    expect(readJwtPayload()).toEqual({ sub: 'admin', role: 'admin', exp: 1893456000 })
  })

  it('pads the base64 segment so payloads whose length is not a multiple of 4 decode', () => {
    setToken(`header.${Buffer.from('{"a":1}', 'utf8').toString('base64')}.sig`)

    expect(readJwtPayload()).toEqual({ a: 1 })
  })

  it('returns an empty object when no token is stored', () => {
    expect(readJwtPayload()).toEqual({})
  })

  it('returns an empty object when the payload is not valid JSON', () => {
    setToken('header.bm90LWpzb24.sig')

    expect(readJwtPayload()).toEqual({})
  })

  it('returns an empty object when the token has no payload segment', () => {
    setToken('only-header')

    expect(readJwtPayload()).toEqual({})
  })
})
