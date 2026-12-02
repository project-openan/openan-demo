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

// 保护的行为：主题持久化到 localStorage 并同步 data-theme 属性，非法值一律回落深色。
import { describe, expect, it } from 'vitest'
import { getTheme, setTheme, toggleTheme } from '../src/theme.js'

describe('主题', () => {
  it('默认深色', () => {
    expect(getTheme()).toBe('dark')
  })

  it('localStorage 中记录 light 时返回浅色', () => {
    localStorage.setItem('openan-debug-theme', 'light')

    expect(getTheme()).toBe('light')
  })

  it('非法记录值按深色处理', () => {
    localStorage.setItem('openan-debug-theme', 'purple')

    expect(getTheme()).toBe('dark')
  })

  it('setTheme 写入 localStorage 并更新根元素属性', () => {
    expect(setTheme('light')).toBe('light')
    expect(localStorage.getItem('openan-debug-theme')).toBe('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')

    expect(setTheme('whatever')).toBe('dark')
    expect(localStorage.getItem('openan-debug-theme')).toBe('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('toggleTheme 在深浅之间往返', () => {
    expect(toggleTheme()).toBe('light')
    expect(toggleTheme()).toBe('dark')
  })
})
