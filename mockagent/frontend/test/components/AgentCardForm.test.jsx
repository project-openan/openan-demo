// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import AgentCardForm, { emptyAgentCard, validateAgentCard } from '../../src/components/AgentCardForm.jsx'

function ControlledForm({ initial, onChange }) {
  const [card, setCard] = useState(initial)
  return (
    <AgentCardForm
      value={card}
      onChange={(next) => {
        setCard(next)
        onChange(next)
      }}
    />
  )
}

function renderForm(initial = emptyAgentCard(), onChange = () => {}) {
  return render(<ControlledForm initial={initial} onChange={onChange} />)
}

const nameInput = () => screen.getByPlaceholderText('例如 RAN Energy Saving Agent')
// 版本字段与接口协议版本共用同一 placeholder，版本字段在文档流中排第一
const versionInput = () => screen.getAllByPlaceholderText('例如 1.0.0')[0]
const descriptionInput = () => screen.getByPlaceholderText(/负责RAN能效优化/)
const organizationInput = () => screen.getByPlaceholderText('例如 Huawei')
const providerUrlInput = () => screen.getByPlaceholderText('例如 https://www.huawei.com')
const extensionUriInputs = () => screen.getAllByPlaceholderText(/projects\.tmforum\.org/)

function fillRequiredCard() {
  fireEvent.change(nameInput(), { target: { value: 'RAN ES Agent' } })
  fireEvent.change(descriptionInput(), { target: { value: '负责 RAN 能效优化' } })
  fireEvent.change(organizationInput(), { target: { value: 'Huawei' } })
}

describe('emptyAgentCard', () => {
  it('starts with the four A2A-T reference extensions and one default interface', () => {
    const card = emptyAgentCard()

    expect(card.version).toBe('1.0.0')
    expect(card.provider).toEqual({ organization: '', url: '' })
    expect(card.capabilities.streaming).toBe(true)
    expect(card.capabilities.extensions).toHaveLength(4)
    expect(card.capabilities.extensions[0].uri).toContain('Task-T/v1')
    expect(card.skills).toEqual([])
    expect(card.supportedInterfaces).toEqual([{ url: '', protocolBinding: 'HTTP+JSON', protocolVersion: '1.0.0' }])
  })

  it('returns a fresh copy so editing one card does not mutate another', () => {
    const first = emptyAgentCard()
    first.capabilities.extensions[0].uri = 'changed'

    expect(emptyAgentCard().capabilities.extensions[0].uri).toContain('Task-T/v1')
  })
})

describe('validateAgentCard', () => {
  const validCard = () => ({
    name: 'RAN ES Agent',
    description: '负责 RAN 能效优化的自主闭环',
    version: '1.0.0',
    provider: { organization: 'Huawei' },
    capabilities: { streaming: true, pushNotifications: false, extensions: [{ uri: 'https://ext/Task-T/v1' }] },
    skills: [{ id: 's1', name: '技能', description: '说明' }],
    supportedInterfaces: [{ url: 'http://127.0.0.1:8080/', protocolBinding: 'HTTP+JSON' }],
  })

  it('accepts a complete card', () => {
    expect(validateAgentCard(validCard())).toEqual([])
  })

  it('requires name, description, version and provider organization', () => {
    const errors = validateAgentCard({})

    expect(errors).toContain('name 必填')
    expect(errors).toContain('description 必填')
    expect(errors).toContain('version 必填')
    expect(errors).toContain('provider.organization 必填')
  })

  it('rejects over-long name, description and version', () => {
    const card = validCard()
    card.name = 'a'.repeat(101)
    card.description = 'd'.repeat(1001)
    card.version = '1'.repeat(51)

    const errors = validateAgentCard(card)

    expect(errors).toContain('name 长度不能超过 100 字符')
    expect(errors).toContain('description 长度不能超过 1000 字符')
    expect(errors).toContain('version 长度不能超过 50 字符')
  })

  it('rejects names with illegal characters', () => {
    const card = validCard()
    card.name = 'RAN/ES Agent!'

    expect(validateAgentCard(card)).toContain('name 仅允许字母、数字、下划线、连字符，单词间可用空格')
  })

  it('accepts names with single spaces between words', () => {
    const card = validCard()
    card.name = 'RAN ES-agent_01'

    expect(validateAgentCard(card)).toEqual([])
  })

  it('requires at least one skill and validates every skill field', () => {
    const card = validCard()
    card.skills = []

    expect(validateAgentCard(card)).toContain('至少需要一个技能 (skills)')

    card.skills = [{ id: '', name: '', description: '' }, { id: 'ok', name: '', description: 'd' }]
    const errors = validateAgentCard(card)

    expect(errors).toContain('技能 #1: id 必填')
    expect(errors).toContain('技能 #1: name 必填')
    expect(errors).toContain('技能 #1: description 必填')
    expect(errors).toContain('技能 #2: name 必填')
  })

  it('requires at least one interface and validates url/binding', () => {
    const card = validCard()
    card.supportedInterfaces = []

    expect(validateAgentCard(card)).toContain('至少需要一个接口 (supportedInterfaces)')

    card.supportedInterfaces = [{ url: '', protocolBinding: '' }, { url: 'http://x', protocolBinding: 'GRPC' }, { url: 'http://y', protocolBinding: 'GRPC' }, { url: 'http://z', protocolBinding: 'GRPC' }]
    const errors = validateAgentCard(card)

    expect(errors).toContain('接口数量不能超过 3')
    expect(errors).toContain('接口 #1: url 必填')
    expect(errors).toContain('接口 #1: protocolBinding 必填')
  })

  it('caps extensions at ten and requires every extension uri', () => {
    const card = validCard()
    card.capabilities.extensions = Array.from({ length: 11 }, (_, index) => ({ uri: index === 0 ? '' : `https://ext/${index}` }))

    const errors = validateAgentCard(card)

    expect(errors).toContain('扩展数量不能超过 10')
    expect(errors).toContain('扩展 #1: uri 必填')
  })

  it('tolerates missing nested objects', () => {
    const errors = validateAgentCard({ name: 'A', description: 'd', version: '1' })

    expect(errors).toEqual(expect.arrayContaining(['provider.organization 必填', '至少需要一个技能 (skills)', '至少需要一个接口 (supportedInterfaces)']))
  })
})

describe('AgentCardForm rendering', () => {
  it('shows the values of the given card', () => {
    renderForm({
      name: 'RAN ES Agent',
      version: '2.0.0',
      description: '闭环优化',
      provider: { organization: 'Huawei', url: 'https://www.huawei.com' },
      capabilities: { streaming: false, pushNotifications: true, extensions: [{ uri: 'https://ext/a', description: 'A' }] },
      skills: [{ id: 's1', name: '技能一', description: '说明', tags: ['a', 'b'] }],
      supportedInterfaces: [{ url: 'http://127.0.0.1:8080/', protocolBinding: 'GRPC', protocolVersion: '1.0.0' }],
      defaultInputModes: ['text', 'json'],
      defaultOutputModes: ['text'],
    })

    expect(nameInput()).toHaveValue('RAN ES Agent')
    expect(versionInput()).toHaveValue('2.0.0')
    expect(descriptionInput()).toHaveValue('闭环优化')
    expect(organizationInput()).toHaveValue('Huawei')
    expect(providerUrlInput()).toHaveValue('https://www.huawei.com')
    expect(screen.getByLabelText('streaming')).not.toBeChecked()
    expect(screen.getByLabelText('pushNotifications')).toBeChecked()
    expect(screen.getByDisplayValue('https://ext/a')).toBeInTheDocument()
    expect(screen.getByDisplayValue('技能一')).toBeInTheDocument()
    expect(screen.getByDisplayValue('a, b')).toBeInTheDocument()
    expect(screen.getByDisplayValue('http://127.0.0.1:8080/')).toBeInTheDocument()
    expect(screen.getAllByPlaceholderText('例如 text, json')[0]).toHaveValue('text, json')
    expect(screen.getAllByPlaceholderText('例如 text, json')[1]).toHaveValue('text')
  })

  it('counts extensions, skills and interfaces against their limits', () => {
    renderForm()

    expect(screen.getByText('4/10')).toBeInTheDocument()
    expect(screen.getByText('0/100')).toBeInTheDocument()
    expect(screen.getByText('1/3')).toBeInTheDocument()
  })

  it('explains the empty skill list and hides the empty extension/interface hints once filled', () => {
    renderForm()

    expect(screen.getByText('暂无技能，注册前至少需要一个技能')).toBeInTheDocument()
    expect(screen.queryByText('暂无扩展')).toBeNull()
    expect(screen.queryByText('暂无接口，注册前至少需要一个接口')).toBeNull()
  })

  it('shows the empty extension hint when the card carries no extension', () => {
    const card = emptyAgentCard()
    card.capabilities.extensions = []
    renderForm(card)

    expect(screen.getByText('暂无扩展')).toBeInTheDocument()
  })

  it('shows the empty interface hint when the card carries no interface', () => {
    const card = emptyAgentCard()
    card.supportedInterfaces = []
    renderForm(card)

    expect(screen.getByText('暂无接口，注册前至少需要一个接口')).toBeInTheDocument()
    expect(screen.getByText('0/3')).toBeInTheDocument()
  })
})

describe('AgentCardForm editing emits full agent cards', () => {
  it('emits a trimmed card with split CSV modes and tags', () => {
    const onChange = vi.fn()
    renderForm(emptyAgentCard(), onChange)

    fireEvent.change(nameInput(), { target: { value: '  RAN ES Agent  ' } })
    fireEvent.change(versionInput(), { target: { value: ' 1.0.1 ' } })
    fireEvent.change(descriptionInput(), { target: { value: ' 闭环优化 ' } })
    fireEvent.change(organizationInput(), { target: { value: ' Huawei ' } })
    fireEvent.change(providerUrlInput(), { target: { value: ' https://www.huawei.com ' } })

    const last = onChange.mock.calls.at(-1)[0]
    expect(last).toMatchObject({
      name: 'RAN ES Agent',
      version: '1.0.1',
      description: '闭环优化',
      provider: { organization: 'Huawei', url: 'https://www.huawei.com' },
    })
  })

  it('omits provider.url when the field is blank', () => {
    const onChange = vi.fn()
    renderForm(emptyAgentCard(), onChange)

    fireEvent.change(organizationInput(), { target: { value: 'Huawei' } })

    expect(onChange.mock.calls.at(-1)[0].provider).toEqual({ organization: 'Huawei' })
  })

  it('toggles capabilities checkboxes', () => {
    const onChange = vi.fn()
    renderForm(emptyAgentCard(), onChange)

    fireEvent.click(screen.getByLabelText('streaming'))
    expect(onChange.mock.calls.at(-1)[0].capabilities.streaming).toBe(false)

    fireEvent.click(screen.getByLabelText('pushNotifications'))
    expect(onChange.mock.calls.at(-1)[0].capabilities.pushNotifications).toBe(true)
  })

  it('adds, edits and removes an extension', () => {
    const onChange = vi.fn()
    renderForm(emptyAgentCard(), onChange)

    fireEvent.click(screen.getByText('添加扩展'))
    expect(screen.getByText('5/10')).toBeInTheDocument()

    fireEvent.change(extensionUriInputs().at(-1), { target: { value: 'https://ext/new' } })
    expect(onChange.mock.calls.at(-1)[0].capabilities.extensions).toHaveLength(5)
    expect(onChange.mock.calls.at(-1)[0].capabilities.extensions.at(-1)).toEqual({ uri: 'https://ext/new', description: '' })

    fireEvent.change(screen.getAllByPlaceholderText('例如 Task-T 结构化提示请求')[0], { target: { value: 'Task-T 结构化提示请求' } })
    expect(onChange.mock.calls.at(-1)[0].capabilities.extensions[0]).toEqual({
      uri: expect.stringContaining('Task-T/v1'),
      description: 'Task-T 结构化提示请求',
    })

    const removeButtons = screen.getAllByTitle('删除')
    fireEvent.click(removeButtons[0])
    expect(onChange.mock.calls.at(-1)[0].capabilities.extensions).toHaveLength(4)
  })

  it('drops extensions without a uri when emitting the card', () => {
    const onChange = vi.fn()
    const card = emptyAgentCard()
    card.capabilities.extensions = [{ uri: '', description: 'no uri' }]
    renderForm(card, onChange)

    fireEvent.click(screen.getByLabelText('streaming'))

    expect(onChange.mock.calls.at(-1)[0].capabilities.extensions).toEqual([])
  })

  it('adds, edits and removes a skill', () => {
    const onChange = vi.fn()
    renderForm(emptyAgentCard(), onChange)

    fireEvent.click(screen.getByText('添加技能'))
    expect(screen.getByText('1/100')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('例如 ran-es-intent-exploration'), { target: { value: 'ran-es' } })
    fireEvent.change(screen.getByPlaceholderText('例如 RAN ES Intent Exploration'), { target: { value: '意图探索' } })
    fireEvent.change(screen.getByPlaceholderText(/评估并确定指定/), { target: { value: '评估并确定目标' } })
    fireEvent.change(screen.getByPlaceholderText('例如 wireless, energy-saving, intent'), { target: { value: 'wireless, energy-saving , ' } })

    expect(onChange.mock.calls.at(-1)[0].skills).toEqual([
      { id: 'ran-es', name: '意图探索', description: '评估并确定目标', tags: ['wireless', 'energy-saving'] },
    ])

    fireEvent.click(screen.getByTitle('删除技能'))
    expect(onChange.mock.calls.at(-1)[0].skills).toEqual([])
    expect(screen.getByText('暂无技能，注册前至少需要一个技能')).toBeInTheDocument()
  })

  it('adds an interface, switches its protocol binding and removes it', () => {
    const onChange = vi.fn()
    renderForm(emptyAgentCard(), onChange)

    fireEvent.click(screen.getByText('+ 添加接口'))
    expect(screen.getByText('2/3')).toBeInTheDocument()

    const rows = screen.getAllByRole('combobox')
    const bindingSelect = rows.at(-1)
    fireEvent.change(bindingSelect, { target: { value: 'GRPC' } })
    expect(onChange.mock.calls.at(-1)[0].supportedInterfaces[1].protocolBinding).toBe('GRPC')

    const urlInputs = screen.getAllByPlaceholderText('例如 http://127.0.0.1:8080/')
    fireEvent.change(urlInputs[1], { target: { value: 'http://127.0.0.1:9100/' } })
    expect(onChange.mock.calls.at(-1)[0].supportedInterfaces[1].url).toBe('http://127.0.0.1:9100/')

    fireEvent.click(screen.getAllByTitle('删除此接口')[1])
    expect(onChange.mock.calls.at(-1)[0].supportedInterfaces).toHaveLength(1)
  })

  it('caps interfaces at three and disables adding more', () => {
    const onChange = vi.fn()
    renderForm(emptyAgentCard(), onChange)

    fireEvent.click(screen.getByText('+ 添加接口'))
    fireEvent.click(screen.getByText('+ 添加接口'))

    expect(screen.getByText('3/3')).toBeInTheDocument()
    expect(screen.getByText('+ 添加接口')).toBeDisabled()
  })

  it('stores input and output modes as comma separated lists', () => {
    const onChange = vi.fn()
    renderForm(emptyAgentCard(), onChange)

    const [inputModes] = screen.getAllByPlaceholderText('例如 text, json')
    fireEvent.change(inputModes, { target: { value: 'text, json' } })

    expect(onChange.mock.calls.at(-1)[0].defaultInputModes).toEqual(['text', 'json'])
    expect(onChange.mock.calls.at(-1)[0].defaultOutputModes).toEqual([])
  })

  it('re-syncs the form when the parent hands in a different card object', () => {
    const { rerender } = render(<AgentCardForm value={emptyAgentCard()} onChange={() => {}} />)

    const next = emptyAgentCard()
    next.name = '外部卡片'
    rerender(<AgentCardForm value={next} onChange={() => {}} />)

    expect(nameInput()).toHaveValue('外部卡片')
  })

  it('keeps the locally typed text when the parent echoes back the emitted object', () => {
    const onChange = vi.fn()
    const { rerender } = render(<AgentCardForm value={emptyAgentCard()} onChange={onChange} />)

    fireEvent.change(nameInput(), { target: { value: ' 带空格 ' } })
    const emitted = onChange.mock.calls.at(-1)[0]
    rerender(<AgentCardForm value={emitted} onChange={onChange} />)

    expect(nameInput()).toHaveValue(' 带空格 ')
  })
})

describe('AgentCardForm field labels', () => {
  it('renders the full field/label structure of the basic section', () => {
    renderForm()

    expect(screen.getByText('基本信息')).toBeInTheDocument()
    expect(screen.getByText('提供者')).toBeInTheDocument()
    expect(screen.getByText('能力')).toBeInTheDocument()
    expect(screen.getByText('扩展 extensions')).toBeInTheDocument()
    expect(screen.getByText('技能 skills')).toBeInTheDocument()
    expect(screen.getByText('接口')).toBeInTheDocument()
    expect(screen.getByText('模式')).toBeInTheDocument()
    expect(screen.getByText('1~3 条；每条 URL 必填，协议绑定与版本必填')).toBeInTheDocument()

    const ifaceHead = screen.getByText('URL').closest('.iface-row')
    expect(within(ifaceHead).getByText('协议绑定')).toBeInTheDocument()
  })
})
