// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest'
import { AGENT_LAYERS, NETWORK_DOMAINS, domainLabel, groupAgents, groupLabel, layerLabel } from '../src/agentGroups.js'

const serviceAgent = { id: 1, layer: 'service', networkDomain: null }
const wirelessAgent = { id: 3, layer: 'network', networkDomain: 'wireless' }
const opticalAgent = { id: 4, layer: 'network', networkDomain: 'optical' }

describe('agent taxonomy', () => {
  it('exposes the two agent layers', () => {
    expect(AGENT_LAYERS.map((layer) => layer.key)).toEqual(['service', 'network'])
    expect(AGENT_LAYERS.map((layer) => layer.label)).toEqual(['服务层 Agent', '网络层 Agent'])
  })

  it('exposes the six network domains', () => {
    expect(NETWORK_DOMAINS.map((domain) => domain.key)).toEqual([
      'wireless', 'datacom', 'optical', 'cloudcore', 'fixedaccess', 'computing',
    ])
  })
})

describe('layerLabel', () => {
  it('names known layers', () => {
    expect(layerLabel('service')).toBe('服务层')
    expect(layerLabel('network')).toBe('网络层')
  })

  it('returns an empty label for unknown layers', () => {
    expect(layerLabel('transport')).toBe('')
    expect(layerLabel(undefined)).toBe('')
  })
})

describe('domainLabel', () => {
  it('translates a network domain key', () => {
    expect(domainLabel('cloudcore')).toBe('云核')
  })

  it('returns an empty label for unknown domains', () => {
    expect(domainLabel('satellite')).toBe('')
  })
})

describe('groupLabel', () => {
  it('labels a network agent with its domain', () => {
    expect(groupLabel(wirelessAgent)).toBe('网络层 · 无线')
  })

  it('labels a network agent without domain as plain network layer', () => {
    expect(groupLabel({ layer: 'network' })).toBe('网络层')
  })

  it('labels a service agent', () => {
    expect(groupLabel(serviceAgent)).toBe('服务层')
  })

  it('returns an empty label when the layer is unknown', () => {
    expect(groupLabel({ layer: 'transport' })).toBe('')
  })
})

describe('groupAgents', () => {
  it('buckets agents by layer and network domain, dropping empty buckets', () => {
    const groups = groupAgents([serviceAgent, wirelessAgent, opticalAgent])

    expect(groups).toEqual([
      { key: 'service', label: '服务层 Agent', agents: [serviceAgent] },
      { key: 'network-wireless', label: '网络层 · 无线', agents: [wirelessAgent] },
      { key: 'network-optical', label: '网络层 · 光', agents: [opticalAgent] },
    ])
  })

  it('ignores agents whose layer/domain is unknown', () => {
    const orphan = { id: 9, layer: 'transport', networkDomain: 'rail' }
    const unknownDomain = { id: 10, layer: 'network', networkDomain: 'satellite' }

    expect(groupAgents([orphan, unknownDomain])).toEqual([])
  })

  it('keeps several agents in the same bucket', () => {
    const secondWireless = { id: 5, layer: 'network', networkDomain: 'wireless' }

    const groups = groupAgents([wirelessAgent, secondWireless])

    expect(groups).toHaveLength(1)
    expect(groups[0].agents).toEqual([wirelessAgent, secondWireless])
  })
})
