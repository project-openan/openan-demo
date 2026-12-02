// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import StatusBadge, { DirectionBadge, HttpStatusBadge, NegotiatedBadge } from '../src/components/StatusBadge.jsx'

describe('StatusBadge', () => {
  it('labels completed tasks with the success variant', () => {
    render(<StatusBadge state="TASK_STATE_COMPLETED" />)

    expect(screen.getByText('COMPLETED')).toHaveClass('badge', 'success')
  })

  it('labels rejected and failed tasks with the danger variant', () => {
    const { rerender } = render(<StatusBadge state="TASK_STATE_REJECTED" />)
    expect(screen.getByText('REJECTED')).toHaveClass('danger')

    rerender(<StatusBadge state="TASK_STATE_FAILED" />)
    expect(screen.getByText('FAILED')).toHaveClass('danger')
  })

  it('labels input-required tasks with the warning variant and canceled with neutral', () => {
    const { rerender } = render(<StatusBadge state="TASK_STATE_INPUT_REQUIRED" />)
    expect(screen.getByText('INPUT_REQUIRED')).toHaveClass('warning')

    rerender(<StatusBadge state="TASK_STATE_CANCELED" />)
    expect(screen.getByText('CANCELED')).toHaveClass('neutral')
  })

  it('falls back to a neutral dash for unknown or missing states', () => {
    const { rerender } = render(<StatusBadge state="TASK_STATE_WORKING" />)
    expect(screen.getByText('WORKING')).toHaveClass('neutral')

    rerender(<StatusBadge state={undefined} />)
    expect(screen.getByText('-')).toHaveClass('neutral')
  })

  it('is exported as the module default', () => {
    expect(StatusBadge).toBeTypeOf('function')
  })
})

describe('HttpStatusBadge', () => {
  it('marks 2xx statuses as success', () => {
    render(<HttpStatusBadge status={201} />)

    expect(screen.getByText('HTTP 201')).toHaveClass('success')
  })

  it('marks non-2xx statuses as danger', () => {
    render(<HttpStatusBadge status={409} />)

    expect(screen.getByText('HTTP 409')).toHaveClass('danger')
  })

  it('renders transfer failure for status 0', () => {
    render(<HttpStatusBadge status={0} />)

    expect(screen.getByText('传输失败')).toHaveClass('danger')
  })

  it('renders a dash when the status is missing', () => {
    render(<HttpStatusBadge status={undefined} />)

    expect(screen.getByText('-')).toHaveClass('danger')
  })
})

describe('DirectionBadge', () => {
  it('renders the direction with the blue variant', () => {
    render(<DirectionBadge direction="inbound" />)

    expect(screen.getByText('inbound')).toHaveClass('blue')
  })

  it('renders a neutral dash without a direction', () => {
    render(<DirectionBadge direction="" />)

    expect(screen.getByText('-')).toHaveClass('neutral')
  })
})

describe('NegotiatedBadge', () => {
  it('renders 是 for negotiated records', () => {
    render(<NegotiatedBadge value />)

    expect(screen.getByText('是')).toHaveClass('indigo')
  })

  it('renders 否 for non-negotiated records', () => {
    render(<NegotiatedBadge value={false} />)

    expect(screen.getByText('否')).toHaveClass('neutral')
  })
})
