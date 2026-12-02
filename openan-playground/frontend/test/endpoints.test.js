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

// 保护的行为：五个调测台的接口目录数据完整（key 唯一、有 method/path/i18n 标签），
// 且带 body 的接口一定给了示例报文，AgentCard 编辑器只挂在注册/更新接口上。
import { describe, expect, it } from 'vitest'
import {
  EXECUTION_ENDPOINTS,
  ONTOLOGY_ENDPOINTS,
  ORCHESTRATION_ENDPOINTS,
  REGISTRY_ENDPOINTS,
} from '../src/endpoints.js'

const CATALOGS = [
  ['registry', REGISTRY_ENDPOINTS],
  ['orchestration', ORCHESTRATION_ENDPOINTS],
  ['execution', EXECUTION_ENDPOINTS],
  ['ontology', ONTOLOGY_ENDPOINTS],
]

const WRITE_METHODS = ['POST', 'PUT', 'PATCH']

describe.each(CATALOGS)('%s 接口目录', (name, endpoints) => {
  it('接口 key 唯一且都有标签、方法与路径', () => {
    expect(endpoints.length).toBeGreaterThan(0)
    expect(new Set(endpoints.map((item) => item.key)).size).toBe(endpoints.length)
    for (const endpoint of endpoints) {
      expect(endpoint.labelKey ?? endpoint.label).toBeTruthy()
      expect(endpoint.method).toMatch(/^(GET|POST|PUT|DELETE|PATCH)$/)
      expect(endpoint.path.startsWith('/')).toBe(true)
    }
  })

  it('写接口的示例报文与请求体形态一致', () => {
    for (const endpoint of endpoints.filter((item) => WRITE_METHODS.includes(item.method))) {
      if (endpoint.bodyEditor === 'agentcard') continue
      expect(endpoint.exampleBody, `${name}.${endpoint.key} 缺少示例报文`).toBeDefined()
    }
  })
})

describe('注册中心接口细节', () => {
  it('注册/更新接口使用 AgentCard 表单编辑器', () => {
    expect(REGISTRY_ENDPOINTS.filter((item) => item.bodyEditor === 'agentcard').map((item) => item.key)).toEqual([
      'register',
      'update',
    ])
  })

  it('注册示例报文是 agentCards 数组且字段齐全', () => {
    const register = REGISTRY_ENDPOINTS.find((item) => item.key === 'register')

    expect(register.exampleBody.agentCards).toHaveLength(1)
    expect(register.exampleBody.agentCards[0]).toMatchObject({
      name: expect.any(String),
      version: '1.0.0',
      provider: { organization: 'OpenAN' },
      skills: [expect.objectContaining({ id: 's1' })],
      supportedInterfaces: [expect.objectContaining({ protocolBinding: 'HTTP+JSON' })],
    })
  })

  it('列表/详情查询带上状态参数', () => {
    const withStatus = REGISTRY_ENDPOINTS.filter((item) => item.path.includes('includeStatus=true'))

    expect(withStatus.map((item) => item.key)).toEqual(['list', 'get'])
  })
})

describe('执行调测台接口细节', () => {
  it('所有执行接口默认带 A2A-Version 头', () => {
    for (const endpoint of EXECUTION_ENDPOINTS) {
      expect(endpoint.defaultHeaders).toEqual({ 'A2A-Version': '1.0' })
    }
  })

  it('发送与流式接口共用同一份 A2A 报文示例', () => {
    const send = EXECUTION_ENDPOINTS.find((item) => item.key === 'send')
    const stream = EXECUTION_ENDPOINTS.find((item) => item.key === 'stream')

    expect(send.exampleBody).toBe(stream.exampleBody)
    expect(send.exampleBody.message).toMatchObject({ role: 'ROLE_USER' })
  })
})
