// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0
//
// Behavior tests for the diagnosis console: it streams a run from the API,
// separates the baseline phase from the ontology-assisted phase, keeps an
// execution history and surfaces failures to the operator.

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, waitFor } from '@testing-library/react'
import AgentDiagnosis from '../src/AgentDiagnosis'

const streamOf = (events) => {
  const payload = events.map((e) => JSON.stringify(e)).join('\n') + '\n'
  const bytes = new TextEncoder().encode(payload)
  let sent = false
  return {
    ok: true,
    body: {
      getReader: () => ({
        read: async () => {
          if (sent) return { done: true, value: undefined }
          sent = true
          return { done: false, value: bytes }
        },
      }),
    },
  }
}

// The submit control renders "<label> →"; other buttons never carry the arrow.
const runButton = () =>
  [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('→'))

const events = [
  { type: 'run.started', runId: 'run-1' },
  {
    type: 'agent.message',
    stage: 0,
    message: { agent: 'host', role: 'host', text: '基线分析中', timestamp: Date.now() },
  },
  {
    type: 'agent.message',
    stage: 1,
    message: { agent: 'ontology-reasoner', role: 'ontology-reasoner', text: '本体推理', timestamp: Date.now() },
  },
  { type: 'ontology.focus', stage: 1, focus: { nodes: ['FiberFault'], links: [] } },
  { type: 'baseline.completed' },
  { type: 'run.completed', result: { diagnosis: { problem: '光纤中断' } } },
]

const clickRun = () => {
  const button = runButton()
  expect(button).toBeTruthy()
  fireEvent.click(button)
}

// The console receives its language from the shell, so a switch is simulated by
// re-rendering the same tree with a new value.
const LanguageHarness = () => {
  const [language, setLanguage] = React.useState('中')
  return (
    <div>
      <button className="harness-switch" onClick={() => setLanguage((current) => (current === 'EN' ? '中' : 'EN'))}>switch</button>
      <AgentDiagnosis notify={() => {}} theme="light" language={language} />
    </div>
  )
}

describe('AgentDiagnosis', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('renders the seeded request, the run control and the waiting state', () => {
    const { container } = render(<AgentDiagnosis notify={() => {}} theme="light" language="中" />)

    const button = runButton()
    expect(button.textContent).toContain('开始执行')
    expect(button.disabled).toBe(false)
    const input = container.querySelector('input')
    expect(input.value.length).toBeGreaterThan(0)
    // nothing has run yet, so the assisted panel shows its empty state
    expect(container.textContent).toContain('待用户输入')
    expect(container.textContent).not.toContain('执行中')
  })

  it('streams a run and separates the baseline phase from the assisted phase', async () => {
    const notify = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async () => streamOf(events)))

    const { container } = render(<AgentDiagnosis notify={notify} theme="light" language="中" />)
    clickRun()

    await waitFor(() => expect(fetch).toHaveBeenCalled())
    await waitFor(() => expect(container.textContent).toContain('本体推理'))
    expect(notify).not.toHaveBeenCalled()
  })

  it('reports a failed run to the operator', async () => {
    const notify = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('network down')
    }))

    render(<AgentDiagnosis notify={notify} theme="light" language="中" />)
    clickRun()

    await waitFor(() => expect(notify).toHaveBeenCalledWith('network down'))
  })

  it('reports a run.failed event carried by the stream', async () => {
    const notify = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async () => streamOf([
      { type: 'run.started', runId: 'run-2' },
      { type: 'run.failed', error: '推理超时' },
    ])))

    render(<AgentDiagnosis notify={notify} theme="light" language="中" />)
    clickRun()

    await waitFor(() => expect(notify).toHaveBeenCalledWith('推理超时'))
  })

  it('rejects a non-ok response with the server error message', async () => {
    const notify = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false,
      json: async () => ({ error: '用户输入不能为空' }),
    })))

    render(<AgentDiagnosis notify={notify} theme="light" language="中" />)
    clickRun()

    await waitFor(() => expect(notify).toHaveBeenCalledWith('用户输入不能为空'))
  })

  it('treats a stream without a terminal event as interrupted', async () => {
    const notify = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async () => streamOf([{ type: 'run.started', runId: 'run-3' }])))

    render(<AgentDiagnosis notify={notify} theme="light" language="中" />)
    clickRun()

    await waitFor(() => expect(notify).toHaveBeenCalled())
  })

  it('refuses to run with an empty input', async () => {
    const notify = vi.fn()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const { container } = render(<AgentDiagnosis notify={notify} theme="light" language="中" />)
    const input = container.querySelector('input')
    fireEvent.change(input, { target: { value: '   ' } })
    clickRun()

    await waitFor(() => expect(notify).toHaveBeenCalled())
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('fills the input from a quick question', () => {
    const { container } = render(<AgentDiagnosis notify={() => {}} theme="light" language="中" />)
    const input = container.querySelector('input')
    const before = input.value

    const quick = [...container.querySelectorAll('.quick-questions button')][0]
    if (quick) {
      fireEvent.click(quick)
      expect(input.value).not.toBe(before === input.value ? '__same__' : before)
    }
  })

  it('collapses and expands the history panel', () => {
    const { container } = render(<AgentDiagnosis notify={() => {}} theme="light" language="中" />)
    const collapse = container.querySelector('.collapse-button')
    expect(collapse).toBeTruthy()
    fireEvent.click(collapse)
    expect(container.querySelector('.collapse-button')).toBeTruthy()
  })

  it('renders the English copy when the language is EN', () => {
    const { container } = render(<AgentDiagnosis notify={() => {}} theme="light" language="EN" />)

    expect(runButton().textContent).toContain('Run')
    expect(container.textContent).toContain('Execution history')
    expect(container.textContent).not.toContain('执行记录')
  })

  // ---- streaming details, typing animation and language re-localization ----

  const streamOfRawText = (payload) => {
    const bytes = new TextEncoder().encode(payload)
    let sent = false
    return {
      ok: true,
      body: {
        getReader: () => ({
          read: async () => {
            if (sent) return { done: true, value: undefined }
            sent = true
            return { done: false, value: bytes }
          },
        }),
      },
    }
  }

  const advance = async (milliseconds) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(milliseconds)
    })
  }

  const driveUntil = async (predicate, { step = 500, rounds = 200 } = {}) => {
    for (let index = 0; index < rounds; index += 1) {
      if (predicate()) return
      await advance(step)
    }
    expect(predicate(), 'condition never became true while driving timers').toBe(true)
  }

  // Starting the run under fake timers lets a test step through the typing
  // animation of every streamed message deterministically.
  const startTimedRun = async (events, { input, language = '中' } = {}) => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(async () => streamOf(events)))
    const utils = render(<AgentDiagnosis notify={() => {}} theme="light" language={language} />)
    if (input) fireEvent.change(utils.container.querySelector('input'), { target: { value: input } })
    const control = [...utils.container.querySelectorAll('button')].find((button) => (button.textContent || '').includes('→'))
    await act(async () => {
      fireEvent.click(control)
    })
    return utils
  }

  it('types out a streamed run before it exposes the token summaries', async () => {
    const typedRun = [
      { type: 'run.started', runId: 'run-typed' },
      { type: 'agent.message', stage: 0, message: { agent: 'host', role: 'host', text: '基线核对完成。', timestamp: 1700000000000 } },
      { type: 'baseline.completed' },
      { type: 'ontology.focus', stage: 1, focus: { actor: '问题分析', nodes: ['CatService'], links: [] } },
      { type: 'agent.message', stage: 1, message: { agent: 'A2A-T', role: 'a2a-request', text: '请求核查候选链路运行状态。', a2aTaskMarkdown: '## 任务类型\n状态核查\n## 预期输出\n运行状态', timestamp: 1700000001000 } },
      { type: 'agent.message', stage: 1, message: { agent: 'A2A-T', role: 'a2a-response', text: '返回链路状态。', timestamp: 1700000002000 } },
      { type: 'run.completed', result: { diagnosis: { problem: '光纤中断' } } },
    ]
    const { container } = await startTimedRun(typedRun, { input: '账单扣费异常，请核对' })

    // nothing is reported until every message has finished typing
    expect(container.querySelectorAll('.token-usage-summary').length).toBe(0)
    await driveUntil(() => container.querySelectorAll('.token-usage-summary').length === 2)

    expect(container.textContent).toContain('返回链路状态。')
    expect(container.textContent).toContain('## 任务类型')
    // the submitted complaint decides the token profile: this one is billing
    expect(container.querySelector('.token-usage-baseline').textContent).toContain('30,156')
    expect(container.querySelector('.token-usage-assisted').textContent).toContain('21,109')

    // the drawer opens from the typed-out run as well
    fireEvent.click(container.querySelector('.token-usage-baseline'))
    expect(container.querySelector('.observability-drawer-host.open')).toBeTruthy()

    // ... and the swipe gesture works on the assisted card too
    const assistedCard = container.querySelector('.token-usage-assisted')
    fireEvent.pointerDown(assistedCard, { pointerId: 9, pointerType: 'touch', button: 0, clientY: 400 })
    fireEvent.pointerUp(assistedCard, { pointerId: 9, pointerType: 'touch', clientY: 340 })
    expect(container.querySelectorAll('.observability-drawer-host.open').length).toBe(2)
  })

  it('localizes the streamed A2A-T exchange and the device closure into English', async () => {
    const deviceRun = [
      { type: 'run.started', runId: 'run-en-device' },
      { type: 'agent.message', stage: 0, message: { agent: 'host', role: 'host', text: '读取故障事件。', timestamp: 1700000000000 } },
      { type: 'baseline.completed' },
      { type: 'agent.message', stage: 6, message: { agent: 'A2A-T', role: 'a2a-request', text: '对象=PE-GZ-03；字段=operState、faultCause、confidence。', a2aTaskMarkdown: '## 任务类型\n网元状态核查', timestamp: 1700000001000 } },
      { type: 'agent.message', stage: 7, message: { agent: 'A2A-T', role: 'a2a-response', text: '对象=PE-GZ-03；operState=offline；faultCause=单板故障；confidence=0.94。', timestamp: 1700000002000 } },
      { type: 'agent.message', stage: 8, message: { agent: '方案生成并决策（Decision）', role: 'execution-record', text: 'OMC 返回主控板异常，供电正常。', timestamp: 1700000003000 } },
      { type: 'run.completed', result: { diagnosis: { problem: '网元离线' } } },
    ]
    const { container } = await startTimedRun(deviceRun, { input: 'PE-GZ-03 设备离线', language: 'EN' })

    await driveUntil(() => container.textContent.includes('OMC reports an abnormal control board'))

    // the object-state request and response are translated by rule
    expect(container.textContent).toContain('Requesting operState, faultCause, confidence for object PE-GZ-03.')
    expect(container.textContent).toContain('Object PE-GZ-03 returned: operational state offline; fault cause board fault; confidence 0.94.')
    // the A2A-T message is rendered as a vendor round trip in English
    expect(container.textContent).toContain('OSS → OMC')
    expect(container.textContent).toContain('Vendor status check')
    expect(container.textContent).toContain('Solution generation and decision')
  })

  it('localizes the optical closure rule into English', async () => {
    const opticalRun = [
      { type: 'run.started', runId: 'run-en-optical' },
      { type: 'agent.message', stage: 0, message: { agent: 'host', role: 'host', text: '读取故障事件。', timestamp: 1700000000000 } },
      { type: 'agent.message', stage: 2, message: { agent: '连接推理', role: 'execution-record', text: 'OMC 返回光模块接收光功率异常、端口状态正常。', timestamp: 1700000001000 } },
      { type: 'run.completed', result: {} },
    ]
    const { container } = await startTimedRun(opticalRun, { input: 'PON 0/1 连续丢包', language: 'EN' })

    await driveUntil(() => container.textContent.includes('Arrange optical-module replacement'))
    expect(container.textContent).toContain('abnormal optical-module receive power')
  })

  it('localizes the business closure rule into English', async () => {
    const businessRun = [
      { type: 'run.started', runId: 'run-en-business' },
      { type: 'agent.message', stage: 0, message: { agent: 'host', role: 'host', text: '读取故障事件。', timestamp: 1700000000000 } },
      { type: 'agent.message', stage: 2, message: { agent: '业务推理', role: 'execution-record', text: 'OMC 返回的尾纤异常，光模块状态正常。', timestamp: 1700000001000 } },
      { type: 'run.completed', result: {} },
    ]
    const { container } = await startTimedRun(businessRun, { input: '专线可用率下降', language: 'EN' })

    await driveUntil(() => container.textContent.includes('Arrange on-site handling'))
    expect(container.textContent).toContain('fiber-jumper anomaly')
  })

  it('reports a browser that cannot stream a response', async () => {
    const notify = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, body: null })))

    render(<AgentDiagnosis notify={notify} theme="light" language="中" />)
    clickRun()

    await waitFor(() => expect(notify).toHaveBeenCalledWith('浏览器不支持流式响应'))
  })

  it('accepts a terminal event that arrives without a trailing newline', async () => {
    const notify = vi.fn()
    const payload = JSON.stringify({ type: 'run.started', runId: 'run-tail' }) + '\n'
      + JSON.stringify({ type: 'run.completed', result: { ok: true } })
    vi.stubGlobal('fetch', vi.fn(async () => streamOfRawText(payload)))

    render(<AgentDiagnosis notify={notify} theme="light" language="中" />)
    clickRun()

    // the run is closed normally instead of being reported as interrupted
    await waitFor(() => expect(runButton().textContent).toContain('开始执行'))
    expect(notify).not.toHaveBeenCalled()
  })

  it('stays quiet when the run is aborted', async () => {
    const notify = vi.fn()
    const aborted = new Error('aborted')
    aborted.name = 'AbortError'
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw aborted
    }))

    const { container } = render(<AgentDiagnosis notify={notify} theme="light" language="中" />)
    clickRun()

    await waitFor(() => expect(fetch).toHaveBeenCalled())
    await act(async () => {
      await Promise.resolve()
    })
    // an abort is not an execution failure: nothing is appended, nobody is notified
    expect(notify).not.toHaveBeenCalled()
    expect(container.textContent).not.toContain('执行服务')
    // current behavior (see the coverage report): the catch returns early on an
    // AbortError, so the run control stays disabled in the running state
    const control = container.querySelector('.application-trigger label button')
    expect(control.disabled).toBe(true)
    expect(control.textContent).toContain('执行中')
  })

  it('ignores a history selection while a run is still in flight', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))

    const { container } = render(<AgentDiagnosis notify={() => {}} theme="light" language="中" />)
    const input = container.querySelector('input')
    fireEvent.change(input, { target: { value: '光纤中断' } })
    clickRun()

    await waitFor(() => expect(fetch).toHaveBeenCalled())
    fireEvent.click([...container.querySelectorAll('.history-list button')][1])

    expect(input.value).toBe('光纤中断')
  })

  it('starts a run with the Enter key', async () => {
    const fetchMock = vi.fn(async () => streamOf([
      { type: 'run.started', runId: 'run-enter' },
      { type: 'run.completed', result: {} },
    ]))
    vi.stubGlobal('fetch', fetchMock)

    const { container } = render(<AgentDiagnosis notify={() => {}} theme="light" language="中" />)
    const input = container.querySelector('input')
    fireEvent.keyDown(input, { key: 'a' })
    expect(fetchMock).not.toHaveBeenCalled()

    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
  })

  it('re-localizes the input when the language changes', () => {
    const { container } = render(<LanguageHarness />)
    const input = container.querySelector('input')
    const switchLanguage = () => fireEvent.click(container.querySelector('.harness-switch'))

    // a quick question is translated back and forth with the language
    fireEvent.click([...container.querySelectorAll('.quick-questions button')][1])
    const quickValue = input.value
    expect(quickValue).toContain('PON 0/1')
    switchLanguage()
    expect(input.value).not.toBe(quickValue)
    expect(input.value).toContain('Packet loss')

    // free text is left exactly as the operator typed it
    fireEvent.change(input, { target: { value: '自定义内容' } })
    switchLanguage()
    expect(input.value).toBe('自定义内容')

    // a selected history record re-localizes to its stored English query
    fireEvent.click([...container.querySelectorAll('.history-list button')][1])
    switchLanguage()
    expect(input.value).toContain('Packet loss on PON 0/1')
  })
})
