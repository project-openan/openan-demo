// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0
//
// Behavior tests for the observability surface of the console: replaying a
// recorded run from the execution history renders the scripted collaboration
// plus a token summary per phase, and each summary opens a drawer that can be
// tabbed through (agent performance, A2A-T messages, call chain, raw events).

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, waitFor } from '@testing-library/react'
import AgentDiagnosis from '../src/AgentDiagnosis'

const historyButtons = (container) => [...container.querySelectorAll('.history-list button')]
const tokenCards = (container) => [...container.querySelectorAll('.token-usage-summary')]
const openDrawer = (container) => container.querySelector('.observability-drawer-host.open')

// A record replay fills both phases without any typing animation, so the token
// summaries are present as soon as the click has been processed.
const replayRecord = (container, index = 0) => {
  fireEvent.click(historyButtons(container)[index])
  return waitFor(() => expect(tokenCards(container).length).toBe(2))
}

const clickTab = (container, variant, label) => {
  const tabs = [...container.querySelectorAll(`#observability-drawer-${variant} [role="tab"]`)]
  const tab = tabs.find((item) => (item.textContent || '').includes(label))
  expect(tab, `tab ${label} in ${variant}`).toBeTruthy()
  fireEvent.click(tab)
  return tab
}

describe('observability of a replayed run', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('renders one token summary per phase when a recorded run is replayed', async () => {
    const { container } = render(<AgentDiagnosis notify={() => {}} theme="light" language="中" />)

    await replayRecord(container, 0)

    const [baselineCard, assistedCard] = tokenCards(container)
    expect(baselineCard.className).toContain('token-usage-baseline')
    expect(assistedCard.className).toContain('token-usage-assisted')
    expect(baselineCard.textContent).toContain('31,786')
    expect(assistedCard.textContent).toContain('22,250')
    expect(container.querySelector('.baseline-panel').className).toContain('has-token-summary')
    expect(container.querySelector('.assisted-panel').className).toContain('has-token-summary')
  })

  it('opens the baseline drawer and visits every tab', async () => {
    const { container } = render(<AgentDiagnosis notify={() => {}} theme="light" language="中" />)
    await replayRecord(container, 0)

    fireEvent.click(tokenCards(container)[0])
    const host = openDrawer(container)
    expect(host).toBeTruthy()
    expect(host.querySelector('.observability-drawer[role="dialog"]')).toBeTruthy()

    // agent performance: latency, duration and the token breakdown
    clickTab(container, 'baseline', 'Agent 与模型性能')
    expect(container.textContent).toContain('首 Token')
    expect(container.textContent).toContain('执行耗时')
    expect(container.querySelectorAll('.observability-run-token-row').length).toBe(3)

    // tools: every A2A-T round of the scripted record is listed
    clickTab(container, 'baseline', 'A2A-T 消息')
    expect(container.querySelectorAll('.observability-run-tool-list .observability-run-chain-row').length).toBe(6)

    // call chain: every scripted message is listed with its execution record
    clickTab(container, 'baseline', '调用链')
    const baselineDrawer = container.querySelector('#observability-drawer-baseline')
    const chainRows = baselineDrawer.querySelectorAll('.observability-run-chain-row')
    expect(chainRows.length).toBe(13)
    expect(baselineDrawer.querySelector('.observability-run-chain-index').textContent).toBe('01')
    expect(container.textContent).toContain('执行记录')

    // raw log: the events rebuilt from the replayed messages are shown as JSON
    clickTab(container, 'baseline', '原始日志')
    const raw = container.querySelector('.observability-run-raw-log')
    expect(raw).toBeTruthy()
    expect(raw.textContent).toContain('agent.message')
    expect(raw.textContent).toContain('run.started')
  })

  it('toggles the drawer closed again from the summary card', async () => {
    const { container } = render(<AgentDiagnosis notify={() => {}} theme="light" language="中" />)
    await replayRecord(container, 0)

    fireEvent.click(tokenCards(container)[0])
    expect(openDrawer(container)).toBeTruthy()

    fireEvent.click(tokenCards(container)[0])
    expect(openDrawer(container)).toBeFalsy()
  })

  it('opens the assisted drawer with its ontology focus events', async () => {
    const { container } = render(<AgentDiagnosis notify={() => {}} theme="light" language="中" />)
    await replayRecord(container, 0)

    fireEvent.click(tokenCards(container)[1])
    expect(openDrawer(container)).toBeTruthy()

    clickTab(container, 'assisted', '原始日志')
    const raw = container.querySelector('.observability-run-raw-log')
    expect(raw.textContent).toContain('ontology.focus')

    clickTab(container, 'assisted', '调用链')
    expect(container.querySelectorAll('#observability-drawer-assisted .observability-run-chain-row').length).toBe(8)
    expect(container.textContent).toContain('方案生成并决策')
  })

  it('opens the card by dragging it upwards and keeps the drag from also clicking', async () => {
    const { container } = render(<AgentDiagnosis notify={() => {}} theme="light" language="中" />)
    await replayRecord(container, 0)
    const card = tokenCards(container)[0]

    fireEvent.pointerDown(card, { pointerId: 1, pointerType: 'touch', button: 0, clientY: 400 })
    fireEvent.pointerUp(card, { pointerId: 1, pointerType: 'touch', clientY: 320 })
    expect(openDrawer(container)).toBeTruthy()

    // the drag suppressed the click that follows it, so the drawer stays open
    fireEvent.click(card)
    expect(openDrawer(container)).toBeTruthy()

    // a later tap on the card closes it again
    fireEvent.click(card)
    expect(openDrawer(container)).toBeFalsy()

    // dragging the open card downwards closes it
    fireEvent.click(card)
    expect(openDrawer(container)).toBeTruthy()
    fireEvent.pointerDown(card, { pointerId: 2, pointerType: 'touch', button: 0, clientY: 100 })
    fireEvent.pointerUp(card, { pointerId: 2, pointerType: 'touch', clientY: 200 })
    expect(openDrawer(container)).toBeFalsy()
  })

  it('ignores a drag that does not move far enough, and non-primary mouse buttons', async () => {
    const { container } = render(<AgentDiagnosis notify={() => {}} theme="light" language="中" />)
    await replayRecord(container, 0)
    const card = tokenCards(container)[0]

    // secondary mouse button is ignored by the pointer-down handler
    fireEvent.pointerDown(card, { pointerId: 3, pointerType: 'mouse', button: 2, clientY: 300 })
    fireEvent.pointerUp(card, { pointerId: 3, pointerType: 'mouse', clientY: 200 })
    expect(openDrawer(container)).toBeFalsy()

    // a short drag is treated as a tap, so the drawer opens on the click
    fireEvent.pointerDown(card, { pointerId: 4, pointerType: 'mouse', button: 0, clientY: 300 })
    fireEvent.pointerUp(card, { pointerId: 4, pointerType: 'mouse', clientY: 297 })
    fireEvent.click(card)
    expect(openDrawer(container)).toBeTruthy()

    fireEvent.pointerCancel(card, { pointerId: 4 })
    expect(openDrawer(container)).toBeTruthy()
  })

  it('replays the PON record with its optical fault narrative', async () => {
    const { container } = render(<AgentDiagnosis notify={() => {}} theme="light" language="中" />)
    await replayRecord(container, 1)

    expect(container.textContent).toContain('OLT-PY-02')
    expect(container.textContent).toContain('光模块故障')
    expect(tokenCards(container)[0].textContent).toContain('31,095')

    fireEvent.click(tokenCards(container)[1])
    clickTab(container, 'assisted', 'A2A-T 消息')
    expect(container.querySelectorAll('.observability-run-tool-list .observability-run-chain-row').length).toBe(2)
    expect(container.textContent).toContain('OSS → OMC')
    expect(container.textContent).toContain('OMC → OSS')
  })

  it('replays the offline network element record with its device narrative', async () => {
    const { container } = render(<AgentDiagnosis notify={() => {}} theme="light" language="中" />)
    await replayRecord(container, 2)

    expect(container.textContent).toContain('PE-GZ-03')
    expect(container.textContent).toContain('单板故障')
    expect(tokenCards(container)[0].textContent).toContain('29,973')

    fireEvent.click(tokenCards(container)[0])
    clickTab(container, 'baseline', 'A2A-T 消息')
    expect(container.querySelectorAll('.observability-run-tool-list .observability-run-chain-row').length).toBe(6)
  })

  it('replays a record in English and localizes every message', async () => {
    const { container } = render(<AgentDiagnosis notify={() => {}} theme="light" language="EN" />)
    await replayRecord(container, 0)

    expect(container.textContent).toContain('Token breakdown')
    // the fiber-jumper conclusion is not in the phrase table, it is localized by rule
    expect(container.textContent).toContain('fiber-jumper fault')
    expect(container.textContent).toContain('Request additional')

    fireEvent.click(tokenCards(container)[0])
    clickTab(container, 'baseline', 'Raw log')
    expect(container.querySelector('.observability-run-raw-log').textContent).toContain('agent.message')

    // durations and latencies are formatted with English units
    clickTab(container, 'baseline', 'Agent & model performance')
    const performance = container.querySelectorAll('#observability-drawer-baseline .observability-run-performance-grid strong')
    expect(performance[0].textContent).toBe('2.1s')
    expect(performance[1].textContent).toBe('1m 32s')
  })

  it('collapses the history strip and expands it again after the run finished', async () => {
    const { container } = render(<AgentDiagnosis notify={() => {}} theme="light" language="中" />)
    await replayRecord(container, 0)

    const page = container.querySelector('.application-page')
    expect(page.classList.contains('history-collapsed')).toBe(false)

    fireEvent.click(container.querySelector('.collapse-button'))
    expect(page.classList.contains('history-collapsed')).toBe(true)
    expect(container.querySelector('.collapse-button').getAttribute('aria-label')).toBe('展开执行记录')

    fireEvent.click(container.querySelector('.collapse-button'))
    expect(page.classList.contains('history-collapsed')).toBe(false)
    expect(container.querySelector('.collapse-button').getAttribute('aria-label')).toBe('折叠执行记录')
  })
})
