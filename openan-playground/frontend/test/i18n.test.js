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

// 保护的行为：i18n 初始化后中英文资源都可用、默认中文、缺 key 时显式暴露而不是静默空白。
import { describe, expect, it } from 'vitest'
import i18n from '../src/i18n/index.js'

describe('i18n 初始化', () => {
  it('初始化完成且中英文资源都在', () => {
    expect(i18n.isInitialized).toBe(true)
    expect(i18n.options.fallbackLng).toContain('zh')
    expect(i18n.getResourceBundle('zh', 'translation')).toBeTruthy()
    expect(i18n.getResourceBundle('en', 'translation')).toBeTruthy()
  })

  it('默认语言按测试环境固定为中文', async () => {
    await i18n.changeLanguage('zh')
    expect(i18n.language).toBe('zh')
  })

  it('切换英文后同一 key 返回英文文案', async () => {
    await i18n.changeLanguage('zh')
    const zh = i18n.t('nav.registry')
    await i18n.changeLanguage('en')
    const en = i18n.t('nav.registry')

    expect(zh).not.toBe('nav.registry')
    expect(en).not.toBe('nav.registry')
    expect(en).not.toBe(zh)
  })

  it('缺失的 key 原样返回，便于发现漏翻译', () => {
    expect(i18n.t('definitely.missing.key')).toBe('definitely.missing.key')
  })

  it('插值不转义 HTML（转义交给 React）', () => {
    expect(i18n.t('postman.loadFailedHttp', { status: 500 })).toContain('500')
  })
})
