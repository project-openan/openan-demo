// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest'
import { getTheme, setTheme, toggleTheme } from '../src/theme.js'

const THEME_KEY = 'openan-debug-theme'

describe('theme', () => {
  it('defaults to the dark theme when nothing is stored', () => {
    expect(getTheme()).toBe('dark')
  })

  it('reads a stored light theme', () => {
    localStorage.setItem(THEME_KEY, 'light')

    expect(getTheme()).toBe('light')
  })

  it('treats an unknown stored value as dark', () => {
    localStorage.setItem(THEME_KEY, 'sepia')

    expect(getTheme()).toBe('dark')
  })

  it('applies and persists the light theme', () => {
    expect(setTheme('light')).toBe('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(localStorage.getItem(THEME_KEY)).toBe('light')
  })

  it('normalizes unknown themes to dark', () => {
    expect(setTheme('sepia')).toBe('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(localStorage.getItem(THEME_KEY)).toBe('dark')
  })

  it('toggles dark to light and back', () => {
    setTheme('dark')

    expect(toggleTheme()).toBe('light')
    expect(getTheme()).toBe('light')
    expect(toggleTheme()).toBe('dark')
    expect(getTheme()).toBe('dark')
  })
})
