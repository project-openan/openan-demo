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

// 保护的行为：JSON 语法高亮对 HTML 特殊字符转义、对 key/字符串/数字/布尔/null 分类；
// 查看组件对字符串与对象两种入参都输出可读 JSON。
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import JsonView, { highlightJson } from '../src/JsonView.jsx'

describe('highlightJson', () => {
  it('转义 HTML 特殊字符，避免注入', () => {
    const html = highlightJson('{"tag": "<b>&</b>"}')

    expect(html).not.toContain('<b>')
    expect(html).toContain('&lt;b&gt;&amp;&lt;/b&gt;')
  })

  it('按 JSON token 类型加类名', () => {
    const html = highlightJson('{"key": "value", "num": -12.5, "ok": true, "none": null}')

    expect(html).toContain('<span class="json-key">"key":</span>')
    expect(html).toContain('<span class="json-str">"value"</span>')
    expect(html).toContain('<span class="json-num">-12.5</span>')
    expect(html).toContain('<span class="json-bool">true</span>')
    expect(html).toContain('<span class="json-null">null</span>')
  })
})

describe('JsonView', () => {
  it('对象格式化为两空格缩进 JSON', () => {
    const { container } = render(<JsonView value={{ a: 1, nested: { b: 'x' } }} />)

    const pre = container.querySelector('pre')
    expect(pre).toHaveClass('pm-code')
    expect(pre.textContent).toContain('"a": 1')
    expect(pre.textContent).toContain('"nested": {')
  })

  it('字符串入参原样展示，null 展示为 null', () => {
    const { container, rerender } = render(<JsonView value={'{"raw": 1}'} className="custom" style={{ maxHeight: 10 }} />)

    const pre = container.querySelector('pre')
    expect(pre).toHaveClass('custom')
    expect(pre).toHaveStyle({ maxHeight: '10px' })
    expect(pre.textContent).toBe('{"raw": 1}')

    rerender(<JsonView value={null} />)
    expect(container.querySelector('pre').textContent).toBe('null')
  })
})
