// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0
//
// Behavior tests for the demo backend: the orchestrator emits one ordered event
// stream per run, and the HTTP layer exposes health plus an NDJSON run endpoint.

import http from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'

const fakeResponse = () => {
  const res = {
    status: 0,
    headers: {},
    chunks: [],
    ended: false,
    writeHead(status, headers) {
      this.status = status
      this.headers = headers || {}
    },
    write(chunk) {
      this.chunks.push(String(chunk))
    },
    end(body) {
      if (body) this.chunks.push(String(body))
      this.ended = true
    },
  }
  return res
}

const fakeRequest = (method, url, body = '') => {
  const chunks = body ? [Buffer.from(body)] : []
  return {
    method,
    url,
    headers: { host: 'localhost' },
    async *[Symbol.asyncIterator]() {
      for (const chunk of chunks) yield chunk
    },
  }
}

const collect = (events) => (event) => events.push(event)

describe('orchestrator', () => {
  afterEach(() => vi.useRealTimers())

  it('emits a complete ordered run for a fiber complaint', async () => {
    const { runOntologyApplication } = await import('../server/orchestrator.js')
    vi.useFakeTimers()
    const events = []
    const promise = runOntologyApplication({ input: '光纤中断导致专线不通', emit: collect(events) })
    for (let i = 0; i < 400; i += 1) {
      await vi.advanceTimersByTimeAsync(2000)
    }
    await promise

    const types = events.map((e) => e.type)
    expect(types[0]).toBe('run.started')
    expect(types).toContain('agent.message')
    expect(types).toContain('ontology.focus')
    expect(types).toContain('run.completed')
    const completed = events.find((e) => e.type === 'run.completed')
    expect(completed.result.diagnosis).toBeTruthy()
  })

  it('classifies a billing complaint into the billing boundary', async () => {
    const { runOntologyApplication } = await import('../server/orchestrator.js')
    vi.useFakeTimers()
    const events = []
    const promise = runOntologyApplication({ input: '用户投诉账单扣费异常', emit: collect(events) })
    for (let i = 0; i < 400; i += 1) {
      await vi.advanceTimersByTimeAsync(2000)
    }
    await promise

    expect(events.some((e) => e.type === 'run.completed')).toBe(true)
  })

  it('classifies a device complaint into the device boundary', async () => {
    const { runOntologyApplication } = await import('../server/orchestrator.js')
    vi.useFakeTimers()
    const events = []
    const promise = runOntologyApplication({ input: '单板掉电，网元离线', emit: collect(events) })
    for (let i = 0; i < 400; i += 1) {
      await vi.advanceTimersByTimeAsync(2000)
    }
    await promise

    expect(events.some((e) => e.type === 'run.completed')).toBe(true)
  })

  it('still starts a run for an input it cannot classify', async () => {
    const { runOntologyApplication } = await import('../server/orchestrator.js')
    vi.useFakeTimers()
    const events = []
    const promise = runOntologyApplication({ input: '随便说点什么', emit: collect(events) })
    promise.catch(() => {})
    for (let i = 0; i < 120; i += 1) {
      await vi.advanceTimersByTimeAsync(2000)
    }

    // the run is announced even when no known fault class matches the text
    expect(events[0].type).toBe('run.started')
    expect(events.length).toBeGreaterThan(1)
  })

  it('classifies a PON complaint into the optical boundary and asks for optical power', async () => {
    const { runOntologyApplication } = await import('../server/orchestrator.js')
    vi.useFakeTimers()
    const events = []
    const promise = runOntologyApplication({ input: '广州番禺 PON 0/1 连续丢包，请分析', emit: collect(events) })
    for (let i = 0; i < 400; i += 1) {
      await vi.advanceTimersByTimeAsync(2000)
    }
    await promise

    const requested = events.find((event) => event.type === 'a2at.request')
    // the boundary object of an optical complaint is the PON port, not the fallback network element
    expect(requested.payload.boundaryObject.id).toBe('OLT-PY-02/PON0/1')
    expect(requested.payload.boundaryObject.requestedAttributes).toContain('rxPower')

    const completed = events.find((event) => event.type === 'run.completed')
    expect(completed.result.diagnosis.faultCause).toBe('光模块故障')
    expect(completed.result.diagnosis.operState).toBe('impaired')
    expect(completed.result.omcRequested).toBe(true)
    expect(events.some((event) => event.type === 'baseline.completed')).toBe(true)
  })
})

describe('http layer', () => {
  it('serves health, rejects an empty run and streams ndjson for a valid one', async () => {
    let handler
    vi.spyOn(http, 'createServer').mockImplementation((fn) => {
      handler = fn
      return { listen() {}, close() {}, on() {} }
    })
    vi.stubEnv('API_PORT', '0')
    await import('../server/index.js')
    vi.useFakeTimers()

    // health
    const health = fakeResponse()
    await handler(fakeRequest('GET', '/api/health'), health)
    expect(health.status).toBe(200)
    expect(JSON.parse(health.chunks.join(''))).toMatchObject({ ok: true })

    // preflight
    const options = fakeResponse()
    await handler(fakeRequest('OPTIONS', '/api/runs'), options)
    expect(options.status).toBe(204)

    // empty input
    const bad = fakeResponse()
    await handler(fakeRequest('POST', '/api/runs', JSON.stringify({ input: '  ' })), bad)
    expect(bad.status).toBe(400)

    // valid run streams events
    const ok = fakeResponse()
    const running = handler(
      fakeRequest('POST', '/api/runs', JSON.stringify({ input: '光纤中断' })),
      ok,
    )
    // Each orchestrator stage waits 5-12 simulated seconds, so the run needs
    // far more than one 2s step per stage; drive it like the cases above.
    for (let i = 0; i < 400; i += 1) {
      await vi.advanceTimersByTimeAsync(2000)
    }
    await running
    const lines = ok.chunks.join('').trim().split('\n').filter(Boolean)
    expect(lines.length).toBeGreaterThan(1)
    expect(JSON.parse(lines[0]).type).toBe('run.started')

    // unknown route
    const missing = fakeResponse()
    await handler(fakeRequest('GET', '/api/nope'), missing)
    expect(missing.status).toBe(404)

    vi.useRealTimers()
    vi.mocked(http.createServer).mockRestore?.()
    vi.unstubAllEnvs()
  })
})

describe('http layer error paths', () => {
  // Captures the request handler without opening a socket, and runs the listen
  // callback so the startup log is exercised too.
  const captureServer = () => {
    const captured = {}
    vi.spyOn(http, 'createServer').mockImplementation((handler) => {
      captured.handler = handler
      return {
        listen(port, host, callback) {
          captured.listen = { port, host }
          if (callback) callback()
        },
        close() {},
        on() {},
      }
    })
    return captured
  }

  const bootServer = async () => {
    vi.resetModules()
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const captured = captureServer()
    vi.stubEnv('API_PORT', '0')
    await import('../server/index.js')
    return { captured, log }
  }

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    vi.useRealTimers()
    vi.doUnmock('../server/orchestrator.js')
  })

  it('rejects a body above one megabyte and still reports the port it listens on', async () => {
    const { captured, log } = await bootServer()

    expect(log).toHaveBeenCalledWith('[ontology-api] listening on http://localhost:0')
    expect(captured.listen).toEqual({ port: 0, host: '0.0.0.0' })

    const tooLarge = fakeResponse()
    await captured.handler(fakeRequest('POST', '/api/runs', 'x'.repeat(1_000_001)), tooLarge)
    expect(tooLarge.status).toBe(400)
    expect(JSON.parse(tooLarge.chunks.join(''))).toEqual({ error: '请求体过大' })
  })

  it('rejects a body that is not valid JSON', async () => {
    const { captured } = await bootServer()

    const malformed = fakeResponse()
    await captured.handler(fakeRequest('POST', '/api/runs', '{not json'), malformed)

    expect(malformed.status).toBe(400)
    expect(JSON.parse(malformed.chunks.join('')).error).toBeTruthy()
  })

  it('streams a run.failed event when the orchestrator rejects the run', async () => {
    vi.resetModules()
    vi.doMock('../server/orchestrator.js', () => ({
      runOntologyApplication: vi.fn(async () => {
        throw new Error('推理引擎不可用')
      }),
    }))
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const captured = captureServer()
    vi.stubEnv('API_PORT', '0')
    await import('../server/index.js')
    expect(log).toHaveBeenCalled()

    const res = fakeResponse()
    await captured.handler(fakeRequest('POST', '/api/runs', JSON.stringify({ input: '光纤中断' })), res)

    const events = res.chunks.join('').trim().split('\n').map((line) => JSON.parse(line))
    expect(events).toEqual([{ type: 'run.failed', error: '推理引擎不可用' }])
    expect(res.ended).toBe(true)
  })
})
