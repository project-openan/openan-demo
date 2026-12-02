// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest'
import { ApiError, api, apiFetch, getToken, setToken } from '../src/api.js'
import { installServer, response, textResponse } from './helpers.js'

const TOKEN_KEY = 'openan-debug-token'

function echoServer(extra = {}) {
  return installServer((call) => {
    const key = `${call.method} ${call.path}`
    if (extra[key]) return extra[key](call)
    return response({ method: call.method, headers: call.headers, body: call.body })
  })
}

describe('token storage', () => {
  it('returns empty string when no token is stored', () => {
    expect(getToken()).toBe('')
  })

  it('stores and removes the token under the debug-token key', () => {
    setToken('abc.def')
    expect(localStorage.getItem(TOKEN_KEY)).toBe('abc.def')
    expect(getToken()).toBe('abc.def')

    setToken('')
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull()
    expect(getToken()).toBe('')
  })
})

describe('apiFetch', () => {
  it('sends JSON content type and Authorization header when a token exists', async () => {
    const { calls } = echoServer()
    setToken('jwt-token')

    const body = await apiFetch('/debug/api/v1/seeds')

    expect(calls[0].headers).toMatchObject({
      'Content-Type': 'application/json',
      Authorization: 'Bearer jwt-token',
    })
    expect(body).toEqual({ method: 'GET', headers: calls[0].headers, body: undefined })
  })

  it('omits Authorization when no token is stored', async () => {
    const { calls } = echoServer()

    await apiFetch('/debug/api/v1/seeds')

    expect(calls[0].headers.Authorization).toBeUndefined()
  })

  it('lets caller headers override the default Content-Type', async () => {
    const { calls } = echoServer()

    await apiFetch('/debug/api/v1/raw', { headers: { 'Content-Type': 'text/plain', 'A2A-Version': '1.0' } })

    expect(calls[0].headers['Content-Type']).toBe('text/plain')
    expect(calls[0].headers['A2A-Version']).toBe('1.0')
  })

  it('returns the parsed JSON body', async () => {
    installServer(() => response({ total: 2, items: [1, 2] }))

    await expect(apiFetch('/debug/api/v1/history')).resolves.toEqual({ total: 2, items: [1, 2] })
  })

  it('returns plain text body as-is when it is not JSON', async () => {
    installServer(() => textResponse('2026-01-01 INFO started'))

    await expect(apiFetch('/debug/api/v1/logs')).resolves.toBe('2026-01-01 INFO started')
  })

  it('returns null for an empty body', async () => {
    installServer(() => textResponse('', 204))

    await expect(apiFetch('/debug/api/v1/mock-instances/1/stop')).resolves.toBeNull()
  })

  it('throws ApiError with the string detail of a failed response', async () => {
    installServer(() => response({ detail: 'duplicate agent (x, y)' }, 409))

    const error = await apiFetch('/debug/api/v1/debug-proxy/registry').catch((err) => err)

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(409)
    expect(error.message).toBe('duplicate agent (x, y)')
  })

  it('serializes an object detail into the error message', async () => {
    installServer(() => response({ detail: { code: 'E_INVALID', field: 'name' } }, 422))

    const error = await apiFetch('/debug/api/v1/users').catch((err) => err)

    expect(error.status).toBe(422)
    expect(error.message).toBe('{"code":"E_INVALID","field":"name"}')
  })

  it('falls back to the HTTP status when the body carries no detail', async () => {
    installServer(() => response('boom', 500))

    const error = await apiFetch('/debug/api/v1/users').catch((err) => err)

    expect(error.message).toBe('HTTP 500')
  })

  it('clears the stored token when a request with a token is rejected with 401', async () => {
    installServer(() => response({ detail: 'token expired' }, 401))
    setToken('expired-token')

    const error = await apiFetch('/debug/api/v1/users').catch((err) => err)

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(401)
    expect(getToken()).toBe('')
  })

  it('keeps the storage untouched when an anonymous request is rejected with 401', async () => {
    installServer(() => response({ detail: 'unauthorized' }, 401))

    await expect(apiFetch('/debug/api/v1/users')).rejects.toThrow('unauthorized')
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull()
  })
})

describe('api facade', () => {
  it('get performs a GET request', async () => {
    const { calls } = echoServer()

    await api.get('/debug/api/v1/seeds')

    expect(calls[0].method).toBe('GET')
    expect(calls[0].body).toBeUndefined()
  })

  it('post/put/patch serialize the JSON payload and set the verb', async () => {
    const { calls } = echoServer()

    await api.post('/debug/api/v1/seeds', { name: 's1' })
    await api.put('/debug/api/v1/seeds/1', { name: 's2' })
    await api.patch('/debug/api/v1/seeds/1', { name: 's3' })

    expect(calls.map((call) => call.method)).toEqual(['POST', 'PUT', 'PATCH'])
    expect(calls.map((call) => call.body)).toEqual([{ name: 's1' }, { name: 's2' }, { name: 's3' }])
  })

  it('del performs a DELETE request', async () => {
    const { calls } = echoServer()

    await api.del('/debug/api/v1/seeds/1')

    expect(calls[0].method).toBe('DELETE')
  })

  it('getText returns the raw string body', async () => {
    installServer(() => textResponse('line-1\nline-2'))

    await expect(api.getText('/debug/api/v1/mock-instances/1/logs')).resolves.toBe('line-1\nline-2')
  })

  it('getText stringifies a non-string JSON body', async () => {
    installServer(() => response({ a: 1 }))

    await expect(api.getText('/debug/api/v1/x')).resolves.toBe('[object Object]')
  })

  it('getText maps a null body to an empty string', async () => {
    installServer(() => textResponse('', 200))

    await expect(api.getText('/debug/api/v1/x')).resolves.toBe('')
  })
})
