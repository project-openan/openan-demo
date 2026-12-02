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

// 保护的行为：AgentCard 表单与卡片 JSON 之间的双向映射（含 trim/CSV 解析/空值省略）、
// 全部校验分支的错误文案与顺序，以及上限按钮的禁用规则。
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../src/i18n/index.js'
import AgentCardForm, {
  emptyAgentCard,
  validateAgentCard,
} from '../src/components/AgentCardForm.jsx'

const EXT_URI_PLACEHOLDER = 'https://projects.tmforum.org/a2aproject/telecommunication/extensions/Task-T/v1'

function blankCard(overrides = {}) {
  return {
    name: '',
    version: '1.0.0',
    description: '',
    provider: { organization: '', url: '' },
    capabilities: { streaming: true, pushNotifications: false, extensions: [] },
    skills: [],
    supportedInterfaces: [{ url: '', protocolBinding: 'HTTP+JSON', protocolVersion: '1.0.0' }],
    defaultInputModes: [],
    defaultOutputModes: [],
    ...overrides,
  }
}

function fullCard(overrides = {}) {
  return {
    name: 'Demo Agent',
    version: '1.2.3',
    description: 'demo card',
    provider: { organization: 'OpenAN', url: 'https://example.com' },
    capabilities: {
      streaming: true,
      pushNotifications: true,
      extensions: [
        { uri: 'https://ext/one', description: 'first' },
        { uri: 'https://ext/two', description: 'second' },
      ],
    },
    skills: [{ id: 's1', name: 'Skill One', description: 'does things', tags: ['a', 'b'] }],
    supportedInterfaces: [{ url: 'http://127.0.0.1:8080/', protocolBinding: 'HTTP+JSON', protocolVersion: '1.0.0' }],
    defaultInputModes: ['text/plain', 'text/html'],
    defaultOutputModes: ['application/json'],
    ...overrides,
  }
}

function lastCard(onChange) {
  return onChange.mock.calls.at(-1)[0]
}

describe('emptyAgentCard', () => {
  it('给出可直接提交的默认卡片骨架（含四条参考扩展）', () => {
    const card = emptyAgentCard()

    expect(card.name).toBe('')
    expect(card.version).toBe('1.0.0')
    expect(card.capabilities.streaming).toBe(true)
    expect(card.capabilities.pushNotifications).toBe(false)
    expect(card.capabilities.extensions).toHaveLength(4)
    expect(card.capabilities.extensions[0].uri).toContain('Task-T')
    expect(card.capabilities.extensions[0].description).not.toBe('agentCard.refExt.taskT')
    expect(card.supportedInterfaces).toEqual([{ url: '', protocolBinding: 'HTTP+JSON', protocolVersion: '1.0.0' }])
    expect(card.skills).toEqual([])
  })

  it('传入 t 时用调用方文案，不传时回落到 i18n 单例', () => {
    const t = (key) => `T(${key})`

    expect(emptyAgentCard(t).capabilities.extensions[0].description).toBe('T(agentCard.refExt.taskT)')
    expect(emptyAgentCard().capabilities.extensions[3].description).toBe(i18n.t('agentCard.refExt.negotiationT'))
  })
})

describe('validateAgentCard', () => {
  it('完整卡片没有错误', () => {
    expect(validateAgentCard(fullCard())).toEqual([])
  })

  it('缺少姓名/描述/版本/组织时逐项报错', () => {
    const errors = validateAgentCard({
      ...fullCard(),
      name: '',
      description: '',
      version: '',
      provider: { organization: '' },
    })

    expect(errors).toEqual([
      i18n.t('agentCard.error.nameRequired'),
      i18n.t('agentCard.error.descriptionRequired'),
      i18n.t('agentCard.error.versionRequired'),
      i18n.t('agentCard.error.providerOrganizationRequired'),
    ])
  })

  it('超长字段按上限报错', () => {
    const errors = validateAgentCard({
      ...fullCard(),
      name: 'a'.repeat(101),
      description: 'd'.repeat(1001),
      version: 'v'.repeat(51),
    })

    expect(errors).toEqual([
      i18n.t('agentCard.error.nameTooLong', { max: 100 }),
      i18n.t('agentCard.error.descriptionTooLong', { max: 1000 }),
      i18n.t('agentCard.error.versionTooLong', { max: 50 }),
    ])
  })

  it('姓名含非法字符时报格式错误', () => {
    expect(validateAgentCard(fullCard({ name: 'bad name! ' }))).toEqual([
      i18n.t('agentCard.error.nameInvalid'),
    ])
  })

  it('技能缺失时报必填，并与字段级错误一起返回', () => {
    expect(validateAgentCard(fullCard({ skills: [] }))).toEqual([i18n.t('agentCard.error.skillsRequired')])

    const errors = validateAgentCard(fullCard({ skills: [{ id: '', name: '', description: '' }] }))
    expect(errors).toEqual([
      i18n.t('agentCard.error.skillFieldRequired', { index: 1, field: 'id' }),
      i18n.t('agentCard.error.skillFieldRequired', { index: 1, field: 'name' }),
      i18n.t('agentCard.error.skillFieldRequired', { index: 1, field: 'description' }),
    ])
  })

  it('接口缺失/超限/字段缺失', () => {
    expect(validateAgentCard(fullCard({ supportedInterfaces: [] }))).toEqual([
      i18n.t('agentCard.error.interfacesRequired'),
    ])

    expect(
      validateAgentCard(fullCard({ supportedInterfaces: new Array(4).fill({ url: 'u', protocolBinding: 'GRPC' }) })),
    ).toEqual([i18n.t('agentCard.error.interfacesTooMany', { max: 3 })])

    expect(validateAgentCard(fullCard({ supportedInterfaces: [{ url: '', protocolBinding: '' }] }))).toEqual([
      i18n.t('agentCard.error.interfaceFieldRequired', { index: 1, field: 'url' }),
      i18n.t('agentCard.error.interfaceFieldRequired', { index: 1, field: 'protocolBinding' }),
    ])
  })

  it('扩展超限与扩展缺少 URI', () => {
    const tooMany = new Array(11).fill({ uri: 'https://ext' })
    expect(validateAgentCard(fullCard({ capabilities: { extensions: tooMany } }))).toEqual([
      i18n.t('agentCard.error.extensionsTooMany', { max: 10 }),
    ])

    expect(validateAgentCard(fullCard({ capabilities: { extensions: [{ description: 'no uri' }] } }))).toEqual([
      i18n.t('agentCard.error.extensionUriRequired', { index: 1 }),
    ])
  })

  it('空卡片按所有必填项缺失处理，且支持自定义 t', () => {
    const t = (key) => `T(${key})`
    const errors = validateAgentCard(undefined, t)

    expect(errors).toEqual([
      'T(agentCard.error.nameRequired)',
      'T(agentCard.error.descriptionRequired)',
      'T(agentCard.error.versionRequired)',
      'T(agentCard.error.providerOrganizationRequired)',
      'T(agentCard.error.skillsRequired)',
      'T(agentCard.error.interfacesRequired)',
    ])
  })
})

describe('AgentCardForm 渲染', () => {
  it('把卡片值填进各字段', () => {
    render(<AgentCardForm value={fullCard()} onChange={vi.fn()} />)

    expect(screen.getByPlaceholderText(i18n.t('agentCard.field.namePlaceholder'))).toHaveValue('Demo Agent')
    expect(screen.getAllByPlaceholderText(i18n.t('agentCard.field.versionPlaceholder'))[0]).toHaveValue('1.2.3')
    expect(screen.getByPlaceholderText(i18n.t('agentCard.field.descriptionPlaceholder'))).toHaveValue('demo card')
    expect(screen.getByPlaceholderText(i18n.t('agentCard.field.organizationPlaceholder'))).toHaveValue('OpenAN')
    expect(screen.getByPlaceholderText(i18n.t('agentCard.field.providerUrlPlaceholder'))).toHaveValue(
      'https://example.com',
    )
    expect(screen.getAllByRole('checkbox')[0]).toBeChecked()
    expect(screen.getAllByRole('checkbox')[1]).toBeChecked()
    expect(screen.getAllByPlaceholderText(EXT_URI_PLACEHOLDER)).toHaveLength(2)
    expect(screen.getByDisplayValue('https://ext/one')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Skill One')).toBeInTheDocument()
    expect(screen.getByDisplayValue('a, b')).toBeInTheDocument()
    expect(screen.getByDisplayValue('http://127.0.0.1:8080/')).toBeInTheDocument()
    expect(screen.getByText(`${2}/${10}`)).toBeInTheDocument()
    expect(screen.getByText(`${1}/${100}`)).toBeInTheDocument()
    expect(screen.getByText(`${1}/${3}`)).toBeInTheDocument()
  })

  it('空集合时给出空态提示，接口为 0 时也渲染提示', () => {
    render(<AgentCardForm value={blankCard({ supportedInterfaces: [] })} onChange={vi.fn()} />)

    expect(screen.getByText(i18n.t('agentCard.ext.empty'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('agentCard.skill.empty'))).toBeInTheDocument()
    expect(screen.getByText(i18n.t('agentCard.iface.empty'))).toBeInTheDocument()
  })
})

describe('AgentCardForm 交互与 onChange 载荷', () => {
  it('输入姓名/版本/描述/组织后回写 trim 过的卡片', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<AgentCardForm value={blankCard()} onChange={onChange} />)

    await user.type(screen.getByPlaceholderText(i18n.t('agentCard.field.namePlaceholder')), 'My Agent')
    const versionInput = screen.getAllByPlaceholderText(i18n.t('agentCard.field.versionPlaceholder'))[0]
    await user.clear(versionInput)
    await user.type(versionInput, '2.0.0')
    await user.type(screen.getByPlaceholderText(i18n.t('agentCard.field.descriptionPlaceholder')), '  desc  ')
    await user.type(screen.getByPlaceholderText(i18n.t('agentCard.field.organizationPlaceholder')), 'OpenAN')

    expect(lastCard(onChange)).toMatchObject({
      name: 'My Agent',
      version: '2.0.0',
      description: 'desc',
      provider: { organization: 'OpenAN' },
    })
  })

  it('内部状态不会被父组件回写的 trim 结果打断（可连续输入空格）', async () => {
    const user = userEvent.setup()
    function Harness() {
      const [card, setCard] = useState(blankCard())
      return <AgentCardForm value={card} onChange={setCard} />
    }
    render(<Harness />)

    const input = screen.getByPlaceholderText(i18n.t('agentCard.field.namePlaceholder'))
    await user.type(input, 'My Agent')

    expect(input).toHaveValue('My Agent')
  })

  it('提供 provider URL 时才写入 provider.url', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<AgentCardForm value={fullCard()} onChange={onChange} />)

    const urlInput = screen.getByPlaceholderText(i18n.t('agentCard.field.providerUrlPlaceholder'))
    await user.clear(urlInput)
    expect(lastCard(onChange).provider.url).toBeUndefined()

    await user.type(urlInput, 'https://new.example')
    expect(lastCard(onChange).provider).toEqual({ organization: 'OpenAN', url: 'https://new.example' })
  })

  it('能力开关映射到 capabilities', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<AgentCardForm value={fullCard({ capabilities: { extensions: [], streaming: true, pushNotifications: false } })} onChange={onChange} />)

    const [streaming, push] = screen.getAllByRole('checkbox')
    await user.click(streaming)
    expect(lastCard(onChange).capabilities.streaming).toBe(false)

    await user.click(push)
    expect(lastCard(onChange).capabilities.pushNotifications).toBe(true)
  })

  it('技能可增删改，标签按逗号拆分', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const { container } = render(<AgentCardForm value={blankCard()} onChange={onChange} />)

    await user.click(screen.getByRole('button', { name: i18n.t('agentCard.skill.add') }))
    expect(lastCard(onChange).skills).toEqual([{ id: '', name: '', description: '', tags: [] }])

    await user.type(screen.getByPlaceholderText(i18n.t('agentCard.skill.idPlaceholder')), 'skill-1')
    await user.type(screen.getByPlaceholderText(i18n.t('agentCard.skill.namePlaceholder')), 'Skill')
    await user.type(screen.getByPlaceholderText(i18n.t('agentCard.skill.descriptionPlaceholder')), 'desc')
    await user.type(screen.getByPlaceholderText(i18n.t('agentCard.skill.tagsPlaceholder')), 'alpha, beta')

    expect(lastCard(onChange).skills[0]).toEqual({
      id: 'skill-1',
      name: 'Skill',
      description: 'desc',
      tags: ['alpha', 'beta'],
    })

    const subCard = container.querySelector('.sub-card')
    await user.click(within(subCard).getByTitle(i18n.t('agentCard.skill.remove')))
    expect(lastCard(onChange).skills).toEqual([])
  })

  it('扩展可增删改，空 URI 的扩展不会进入提交载荷', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const { container } = render(<AgentCardForm value={blankCard()} onChange={onChange} />)

    await user.click(screen.getByRole('button', { name: i18n.t('agentCard.ext.add') }))
    expect(lastCard(onChange).capabilities.extensions).toEqual([])
    expect(screen.getByText(`1/${10}`)).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText(EXT_URI_PLACEHOLDER), 'https://ext/new')
    await user.type(screen.getByPlaceholderText(i18n.t('agentCard.ext.descriptionPlaceholder')), ' desc ')
    expect(lastCard(onChange).capabilities.extensions).toEqual([
      { uri: 'https://ext/new', description: 'desc' },
    ])

    const subCard = container.querySelector('.sub-card')
    await user.click(within(subCard).getByTitle(i18n.t('common.delete')))
    expect(lastCard(onChange).capabilities.extensions).toEqual([])
  })

  it('接口可增删，协议绑定下拉映射到 protocolBinding，最后一个不可删', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const { container } = render(<AgentCardForm value={blankCard()} onChange={onChange} />)

    const selects = container.querySelectorAll('.iface-row select')
    await user.selectOptions(selects[0], 'GRPC')
    expect(lastCard(onChange).supportedInterfaces[0].protocolBinding).toBe('GRPC')

    await user.click(screen.getByRole('button', { name: i18n.t('agentCard.iface.add') }))
    expect(lastCard(onChange).supportedInterfaces).toHaveLength(2)

    const removeButtons = container.querySelectorAll('.iface-row .icon-btn')
    expect(removeButtons[0]).toBeEnabled()
    await user.click(removeButtons[0])
    expect(lastCard(onChange).supportedInterfaces).toHaveLength(1)

    expect(container.querySelector('.iface-row .icon-btn')).toBeDisabled()
  })

  it('输入/输出模态按 CSV 解析', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<AgentCardForm value={blankCard()} onChange={onChange} />)

    const [inputModes, outputModes] = screen.getAllByPlaceholderText(i18n.t('agentCard.mode.placeholder'))
    await user.type(inputModes, 'text/plain, audio/wav')
    await user.type(outputModes, 'application/json')

    expect(lastCard(onChange).defaultInputModes).toEqual(['text/plain', 'audio/wav'])
    expect(lastCard(onChange).defaultOutputModes).toEqual(['application/json'])
  })

  it('外部换值后表单重新同步', () => {
    const { rerender } = render(<AgentCardForm value={blankCard()} onChange={vi.fn()} />)

    rerender(<AgentCardForm value={fullCard()} onChange={vi.fn()} />)

    expect(screen.getByPlaceholderText(i18n.t('agentCard.field.namePlaceholder'))).toHaveValue('Demo Agent')
  })

  it('达到上限后新增按钮禁用', () => {
    const manyExtensions = new Array(10).fill({ uri: 'https://ext', description: '' })
    const manySkills = new Array(100).fill({ id: 's', name: 'n', description: 'd', tags: [] })
    const manyInterfaces = new Array(3).fill({ url: 'u', protocolBinding: 'GRPC', protocolVersion: '1.0.0' })

    render(
      <AgentCardForm
        value={fullCard({
          capabilities: { extensions: manyExtensions },
          skills: manySkills,
          supportedInterfaces: manyInterfaces,
        })}
        onChange={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: i18n.t('agentCard.ext.add') })).toBeDisabled()
    expect(screen.getByRole('button', { name: i18n.t('agentCard.skill.add') })).toBeDisabled()
    expect(screen.getByRole('button', { name: i18n.t('agentCard.iface.add') })).toBeDisabled()
  })
})
