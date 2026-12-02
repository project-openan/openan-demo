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

// 保护的行为：从 token 中解出用户角色/用户名，任何畸形 token 都退化为空对象而不是抛错。
import { describe, expect, it } from 'vitest'
import { readJwtPayload } from '../src/jwt.js'
import { setToken } from '../src/api.js'

function tokenWith(payload) {
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  return `header.${b64}.signature`
}

describe('readJwtPayload', () => {
  it('未登录时返回空对象', () => {
    expect(readJwtPayload()).toEqual({})
  })

  it('解出 base64url 编码的 payload', () => {
    setToken(tokenWith({ sub: 'alice', role: 'admin' }))

    expect(readJwtPayload()).toEqual({ sub: 'alice', role: 'admin' })
  })

  it('token 结构不完整时返回空对象', () => {
    setToken('not-a-jwt')

    expect(readJwtPayload()).toEqual({})
  })

  it('payload 不是合法 JSON 时返回空对象', () => {
    setToken(`header.${Buffer.from('not json').toString('base64url')}.signature`)

    expect(readJwtPayload()).toEqual({})
  })
})
