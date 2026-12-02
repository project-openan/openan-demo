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

// 保护的行为：任务状态/HTTP 状态/方向/协商标记的徽标文案与配色变体。
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import i18n from '../src/i18n/index.js'
import StatusBadge, {
  DirectionBadge,
  HttpStatusBadge,
  NegotiatedBadge,
  StatusBadge as NamedStatusBadge,
} from '../src/components/StatusBadge.jsx'

describe('StatusBadge', () => {
  it('已知任务状态映射到对应配色并去掉前缀', () => {
    const { rerender } = render(<StatusBadge state="TASK_STATE_COMPLETED" />)
    expect(screen.getByText('COMPLETED')).toHaveClass('badge', 'success')

    rerender(<StatusBadge state="TASK_STATE_REJECTED" />)
    expect(screen.getByText('REJECTED')).toHaveClass('danger')

    rerender(<StatusBadge state="TASK_STATE_INPUT_REQUIRED" />)
    expect(screen.getByText('INPUT_REQUIRED')).toHaveClass('warning')

    rerender(<StatusBadge state="TASK_STATE_CANCELED" />)
    expect(screen.getByText('CANCELED')).toHaveClass('neutral')
  })

  it('未知状态用 neutral，空状态显示占位符', () => {
    const { rerender } = render(<StatusBadge state="CUSTOM_STATE" />)
    expect(screen.getByText('CUSTOM_STATE')).toHaveClass('neutral')

    rerender(<StatusBadge state={undefined} />)
    expect(screen.getByText('-')).toHaveClass('neutral')
  })

  it('默认导出与具名导出是同一个组件', () => {
    expect(StatusBadge).toBe(NamedStatusBadge)
  })
})

describe('HttpStatusBadge', () => {
  it('2xx 为 success，其它为 danger', () => {
    const { rerender } = render(<HttpStatusBadge status={201} />)
    expect(screen.getByText('HTTP 201')).toHaveClass('success')

    rerender(<HttpStatusBadge status={404} />)
    expect(screen.getByText('HTTP 404')).toHaveClass('danger')
  })

  it('0 表示传输失败，缺失状态显示占位符', () => {
    const { rerender } = render(<HttpStatusBadge status={0} />)
    expect(screen.getByText(i18n.t('statusBadge.transportFailed'))).toHaveClass('danger')

    rerender(<HttpStatusBadge status={undefined} />)
    expect(screen.getByText('-')).toHaveClass('danger')
  })
})

describe('DirectionBadge', () => {
  it('有方向为蓝色徽标，无方向显示占位符', () => {
    const { rerender } = render(<DirectionBadge direction="inbound" />)
    expect(screen.getByText('inbound')).toHaveClass('blue')

    rerender(<DirectionBadge direction="" />)
    expect(screen.getByText('-')).toHaveClass('neutral')
  })
})

describe('NegotiatedBadge', () => {
  it('按布尔值显示是/否并切换配色', () => {
    const { rerender } = render(<NegotiatedBadge value />)
    expect(screen.getByText(i18n.t('statusBadge.yes'))).toHaveClass('indigo')

    rerender(<NegotiatedBadge value={false} />)
    expect(screen.getByText(i18n.t('statusBadge.no'))).toHaveClass('neutral')
  })
})
