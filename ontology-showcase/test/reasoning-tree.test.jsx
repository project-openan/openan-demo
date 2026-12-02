// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0
//
// Behavior tests for the reasoning tree: it stays collapsed until a run records
// focus history, then draws only the ontology branches the run actually reached,
// choosing the fault preset from the input text and the diagnosis.

import React from 'react'
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import ReasoningTree from '../src/ReasoningTree'

// keepReachedBranches walks from the root, so the whole chain must be reached.
const FIBER_CHAIN = ['TaskFaultAwareness', 'TaskProblemAnalysis', 'CatCrossDomain',
  'CatConnection', 'CatService', 'TunnelFault', 'FiberFault']
const DEVICE_CHAIN = ['TaskFaultAwareness', 'TaskProblemAnalysis', 'CatDevice', 'BoardFault']
const focus = (nodes, extra = {}) => ({ title: 't', nodes, ...extra })

describe('ReasoningTree', () => {
  it('stays collapsed before any execution produced focus history', () => {
    const { container } = render(
      <ReasoningTree result={null} theme="light" hasExecution={false} />,
    )

    expect(container.querySelector('.nary-tree-wrapper.compact-aux')).toBeTruthy()
    expect(container.querySelector('svg')).toBeNull()
  })

  it('stays collapsed when the run exists but no focus was recorded', () => {
    const { container } = render(
      <ReasoningTree result={{}} theme="light" hasExecution focusHistory={[]} />,
    )

    expect(container.querySelector('svg')).toBeNull()
  })

  it('draws the reached branch and prunes the siblings that were never reached', () => {
    const { container } = render(
      <ReasoningTree
        result={{ diagnosis: { problem: '光纤中断' } }}
        theme="light"
        hasExecution
        focusHistory={[focus(FIBER_CHAIN)]}
      />,
    )

    expect(container.querySelector('svg')).toBeTruthy()
    expect(container.textContent).toContain('光纤')
    // a separate outcome of the same category was not reached, so it is pruned
    expect(container.textContent).not.toContain('光模块')
  })

  it('truncates a long root label instead of overflowing the node', () => {
    const { container } = render(
      <ReasoningTree
        result={{ diagnosis: { problem: 'GD-DL-2048 专线可用率下降' } }}
        theme="dark"
        hasExecution
        focusHistory={[focus(FIBER_CHAIN)]}
      />,
    )

    // displayNodeName caps the root at 7 characters for the Chinese layout
    expect(container.textContent).toContain('GD-DL-2...')
    expect(container.textContent).not.toContain('专线可用率下降')
  })

  it('switches the whole tree to English through the language prop', () => {
    const { container } = render(
      <ReasoningTree
        result={{ diagnosis: { problem: 'fiber cut' } }}
        theme="light"
        hasExecution
        language="EN"
        focusHistory={[focus(FIBER_CHAIN)]}
      />,
    )

    expect(container.querySelector('.nary-tree-en')).toBeTruthy()
    expect(container.querySelector('svg')).toBeTruthy()
  })

  it('picks the device preset when the diagnosis names a board fault', () => {
    const { container } = render(
      <ReasoningTree
        result={{ diagnosis: { faultCause: '单板故障', problem: '单板掉电' } }}
        theme="light"
        hasExecution
        focusHistory={[focus(DEVICE_CHAIN)]}
      />,
    )

    expect(container.textContent).toContain('单板')
  })

  it('picks the billing preset when the input talks about charging', () => {
    const { container } = render(
      <ReasoningTree
        result={{}}
        theme="light"
        hasExecution
        input="用户投诉账单扣费异常"
        focusHistory={[focus(['TaskFaultAwareness', 'TaskProblemAnalysis'])]}
      />,
    )

    expect(container.querySelector('svg')).toBeTruthy()
    expect(container.textContent).toContain('账单')
  })

  it('picks the optical preset when a focus record names the optical module', () => {
    const { container } = render(
      <ReasoningTree
        result={{}}
        theme="light"
        hasExecution
        input="光路劣化"
        focusHistory={[focus(['OpticalModule'])]}
      />,
    )

    expect(container.querySelector('svg')).toBeTruthy()
  })

  it('highlights the links of the most recent focus record', () => {
    const { container } = render(
      <ReasoningTree
        result={{ diagnosis: { problem: '跨专业故障' } }}
        theme="light"
        hasExecution
        focusHistory={[
          focus(FIBER_CHAIN, { links: [] }),
          focus(DEVICE_CHAIN, { links: ['定界定位包含设备类'] }),
        ]}
      />,
    )

    const solid = [...container.querySelectorAll('path')].filter(
      (p) => p.getAttribute('stroke-dasharray') === 'none',
    )
    expect(solid.length).toBeGreaterThan(0)
  })

  it('renders light and dark wrappers distinctly', () => {
    const light = render(
      <ReasoningTree result={{}} theme="light" hasExecution focusHistory={[focus(FIBER_CHAIN)]} />,
    )
    const dark = render(
      <ReasoningTree result={{}} theme="dark" hasExecution focusHistory={[focus(FIBER_CHAIN)]} />,
    )

    expect(light.container.querySelector('.light-theme')).toBeTruthy()
    expect(dark.container.querySelector('.light-theme')).toBeNull()
  })
})
