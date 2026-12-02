// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0
//
// Behavior tests for the demo shell: preferences, theme and language side
// effects, the responsive design canvas, tab switching and the layer filter.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import App from '../src/App'

const KEY = 'ontology-demo:preferences'

const setViewport = (width, height) => {
  Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: width })
  Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: height })
}

const runControl = () => [...document.querySelectorAll('button')].find((button) => (button.textContent || '').includes('→'))

describe('App shell', () => {
  beforeEach(() => {
    window.localStorage.clear()
    setViewport(1706, 960)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('defaults to English and the dark theme when nothing is stored', () => {
    render(<App />)

    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.documentElement.lang).toBe('en')
    expect(screen.getByLabelText(/OpenAN Telecom Operator Ontology Demo/)).toBeTruthy()
  })

  it('restores the stored language and theme', () => {
    window.localStorage.setItem(KEY, JSON.stringify({ language: '中', theme: 'light' }))
    const { container } = render(<App />)

    expect(document.documentElement.dataset.theme).toBe('light')
    expect(document.documentElement.lang).toBe('zh-CN')
    expect(container.querySelector('.app-shell.light-theme')).toBeTruthy()
  })

  it('falls back to the defaults when the stored preferences are corrupt', () => {
    window.localStorage.setItem(KEY, 'not json')
    render(<App />)

    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.documentElement.lang).toBe('en')
  })

  it('persists the theme and flips the document attribute', () => {
    render(<App />)
    fireEvent.click(document.querySelector('.theme-toggle'))

    expect(document.documentElement.dataset.theme).toBe('light')
    expect(JSON.parse(window.localStorage.getItem(KEY)).theme).toBe('light')
  })

  it('switches language and persists it', () => {
    render(<App />)
    const zh = [...document.querySelectorAll('.language-switch button')].find((b) => b.textContent === '中')
    fireEvent.click(zh)

    expect(document.documentElement.lang).toBe('zh-CN')
    expect(JSON.parse(window.localStorage.getItem(KEY)).language).toBe('中')
  })

  it('scales the design canvas on a desktop viewport and publishes the layout info', () => {
    setViewport(2000, 1200)
    const { container } = render(<App />)

    const shell = container.querySelector('.app-shell')
    expect(shell.style.getPropertyValue('--canvas-width')).toContain('px')
    expect(window.__ONTOLOGY_LAYOUT_INFO__.viewport).toBe('2000x1200')
  })

  it('drops the scaling on a narrow viewport', () => {
    setViewport(600, 900)
    const { container } = render(<App />)

    const shell = container.querySelector('.app-shell')
    expect(shell.style.getPropertyValue('--canvas-width')).toBe('')
  })

  it('recomputes the canvas when the window is resized', async () => {
    const { container } = render(<App />)
    setViewport(600, 900)
    fireEvent(window, new Event('resize'))

    await waitFor(() => {
      expect(container.querySelector('.app-shell').style.getPropertyValue('--canvas-width')).toBe('')
    })
  })

  it('opens the T-Box tab, filters layers and searches', () => {
    const { container } = render(<App />)
    const tbox = [...container.querySelectorAll('.primary-nav button')][0]
    fireEvent.click(tbox)

    expect(container.querySelector('.primary-nav.tbox-active')).toBeTruthy()

    const layerButton = container.querySelector('.layer-item')
    expect(layerButton).toBeTruthy()
    const before = layerButton.textContent
    fireEvent.click(layerButton)
    expect(layerButton.textContent).not.toBe(before)

    const search = container.querySelector('.search-box input')
    fireEvent.change(search, { target: { value: '光纤' } })
    expect(container.querySelector('.search-hint').textContent).toContain('光纤')
  })

  it('previews a layer on hover and focus, and clears the preview on leave and blur', () => {
    const { container } = render(<App />)
    fireEvent.click([...container.querySelectorAll('.primary-nav button')][0])

    const frame = container.querySelector('.model-canvas iframe')
    const post = vi.spyOn(frame.contentWindow, 'postMessage')
    const previews = () => post.mock.calls
      .map(([message]) => message)
      .filter((message) => message.type === 'ontology-layer-preview')

    const layerButton = container.querySelector('.layer-item')
    fireEvent.mouseEnter(layerButton)
    fireEvent.focus(layerButton)
    expect(previews().at(-1)).toEqual({ type: 'ontology-layer-preview', layer: 'business' })

    fireEvent.mouseLeave(layerButton)
    expect(previews().at(-1)).toEqual({ type: 'ontology-layer-preview', layer: null })
    fireEvent.blur(layerButton)
    expect(previews().at(-1)).toEqual({ type: 'ontology-layer-preview', layer: null })
    // one preview request per enter/focus, one clear per leave/blur
    expect(previews()).toHaveLength(4)
  })

  it('raises a toast when the console reports a failed run, and clears it again', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('后台执行失败')
    }))
    render(<App />)

    await act(async () => {
      fireEvent.click(runControl())
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
    })

    expect(document.querySelector('.toast').textContent).toBe('后台执行失败')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2700)
    })
    expect(document.querySelector('.toast')).toBeFalsy()
  })

  it('switches back from the T-Box tab to the A-Box tab', () => {
    const { container } = render(<App />)
    const [tboxNav, aboxNav] = container.querySelectorAll('.primary-nav button')

    fireEvent.click(tboxNav)
    expect(container.querySelector('.primary-nav').className).toContain('tbox-active')
    expect(container.querySelectorAll('.tab-panel')[1].className).toContain('is-active')

    fireEvent.click(aboxNav)
    expect(container.querySelector('.primary-nav').className).toContain('abox-active')
    expect(container.querySelectorAll('.tab-panel')[0].className).toContain('is-active')
  })

  it('republishes the theme and the layer filter when the T-Box frame loads', () => {
    const { container } = render(<App />)
    fireEvent.click(container.querySelectorAll('.primary-nav button')[0])

    const frame = container.querySelector('.model-canvas iframe')
    expect(frame).toBeTruthy()
    const post = vi.spyOn(frame.contentWindow, 'postMessage')

    fireEvent.load(frame)

    expect(post).toHaveBeenCalledWith({ type: 'ontology-theme', theme: 'dark' }, '*')
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ type: 'ontology-layer-filter', enabled: expect.any(Array) }), '*')
  })
})
