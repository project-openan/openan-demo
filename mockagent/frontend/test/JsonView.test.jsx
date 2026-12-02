// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import JsonView, { highlightJson } from '../src/JsonView.jsx'

describe('highlightJson', () => {
  it('escapes HTML before adding highlight spans', () => {
    expect(highlightJson('<a & b>')).toBe('&lt;a &amp; b&gt;')
  })

  it('marks object keys and string values differently', () => {
    expect(highlightJson('{"detail":"duplicate agent"}')).toBe(
      '{<span class="json-key">"detail":</span><span class="json-str">"duplicate agent"</span>}',
    )
  })

  it('marks booleans, null and numbers', () => {
    const html = highlightJson('{"ok":true,"off":false,"none":null,"n":-12.5,"big":1e3}')

    expect(html).toContain('<span class="json-bool">true</span>')
    expect(html).toContain('<span class="json-bool">false</span>')
    expect(html).toContain('<span class="json-null">null</span>')
    expect(html).toContain('<span class="json-num">-12.5</span>')
    expect(html).toContain('<span class="json-num">1e3</span>')
  })

  it('leaves punctuation outside of spans', () => {
    expect(highlightJson('[1,2]')).toBe('[<span class="json-num">1</span>,<span class="json-num">2</span>]')
  })
})

describe('JsonView', () => {
  it('pretty prints an object value', () => {
    render(<JsonView value={{ mock: true }} />)

    expect(screen.getByText(/"mock"/, { exact: false })).toBeInTheDocument()
  })

  it('renders a string value verbatim instead of re-quoting it', () => {
    const { container } = render(<JsonView value={'{"raw":1}'} />)

    expect(container.querySelector('pre')).toHaveTextContent('{"raw":1}')
  })

  it('renders null for undefined values', () => {
    const { container } = render(<JsonView value={undefined} />)

    expect(container.querySelector('pre')).toHaveTextContent('null')
  })

  it('applies the default and custom class names plus inline style', () => {
    const { container, rerender } = render(<JsonView value={{ a: 1 }} style={{ maxHeight: 120 }} />)
    const pre = container.querySelector('pre')

    expect(pre).toHaveClass('pm-code')
    expect(pre.getAttribute('style')).toContain('max-height: 120px')

    rerender(<JsonView value={{ a: 1 }} className="json" />)
    expect(container.querySelector('pre')).toHaveClass('json')
  })
})
