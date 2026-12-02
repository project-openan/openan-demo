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

// 保护的行为：Agent 分层/域标签的映射，以及按层+域分桶时的顺序与过滤规则。
import { describe, expect, it } from 'vitest'
import { AGENT_LAYERS, NETWORK_DOMAINS, domainLabel, groupAgents, groupLabel, layerLabel } from '../src/agentGroups.js'

const serviceAgent = { id: 1, layer: 'service', networkDomain: null }
const wirelessAgent = { id: 2, layer: 'network', networkDomain: 'wireless' }
const datacomAgent = { id: 3, layer: 'network', networkDomain: 'datacom' }
const bareNetworkAgent = { id: 4, layer: 'network', networkDomain: null }
const unknownLayerAgent = { id: 5, layer: 'other' }
const unknownDomainAgent = { id: 6, layer: 'network', networkDomain: 'satellite' }

describe('分层/域常量', () => {
  it('分层与网络域清单固定', () => {
    expect(AGENT_LAYERS.map((item) => item.key)).toEqual(['service', 'network'])
    expect(NETWORK_DOMAINS.map((item) => item.key)).toEqual(['wireless', 'datacom', 'optical', 'cloudcore'])
  })
})

describe('layerLabel', () => {
  it('service/network 有中文标签，未知层为空串', () => {
    expect(layerLabel('service')).toBe('服务层')
    expect(layerLabel('network')).toBe('网络层')
    expect(layerLabel('unknown')).toBe('')
  })
})

describe('domainLabel', () => {
  it('已知网络域返回中文名，未知域为空串', () => {
    expect(domainLabel('wireless')).toBe('无线')
    expect(domainLabel('cloudcore')).toBe('云核')
    expect(domainLabel('satellite')).toBe('')
    expect(domainLabel(undefined)).toBe('')
  })
})

describe('groupLabel', () => {
  it('网络层带域时拼域名，缺域时只写网络层', () => {
    expect(groupLabel(wirelessAgent)).toBe('网络层 · 无线')
    expect(groupLabel(bareNetworkAgent)).toBe('网络层')
    expect(groupLabel(unknownDomainAgent)).toBe('网络层')
  })

  it('服务层固定文案，其它层为空串', () => {
    expect(groupLabel(serviceAgent)).toBe('服务层')
    expect(groupLabel(unknownLayerAgent)).toBe('')
  })
})

describe('groupAgents', () => {
  it('按固定顺序分桶，只保留非空桶', () => {
    const groups = groupAgents([datacomAgent, serviceAgent, unknownLayerAgent, unknownDomainAgent, wirelessAgent])

    expect(groups.map((group) => group.key)).toEqual(['service', 'network-wireless', 'network-datacom'])
    expect(groups.map((group) => group.label)).toEqual(['服务层 Agent', '网络层 · 无线', '网络层 · 数通'])
    expect(groups[0].agents).toEqual([serviceAgent])
    expect(groups[1].agents).toEqual([wirelessAgent])
    expect(groups[2].agents).toEqual([datacomAgent])
  })

  it('全部被过滤时返回空数组', () => {
    expect(groupAgents([unknownLayerAgent, unknownDomainAgent])).toEqual([])
  })
})
