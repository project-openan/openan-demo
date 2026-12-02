// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** TraceFlowView — the A2A-T message flow: step separators, participant chips,
 *  protocol tags, self-loop markers and the multimodal attachment counter. */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import TraceFlowView from '../../src/components/TraceFlowView.jsx';
import { AGENTS, MESSAGES, STEPS, pick, pickEn, tr, trEn } from '../utils.jsx';

const renderFlow = (props = {}) => render(
    <TraceFlowView tr={tr} pick={pick} agents={AGENTS} steps={STEPS} messages={MESSAGES} {...props} />,
);

describe('TraceFlowView', () => {
    it('shows the empty state before any message arrives', () => {
        renderFlow({ messages: [] });
        expect(screen.getByText('对话流 · A2A-T 消息')).toBeInTheDocument();
        expect(screen.getByText('0 条消息')).toBeInTheDocument();
        expect(screen.getByText('等待消息流入…')).toBeInTheDocument();
    });

    it('counts the rendered messages in the header', () => {
        renderFlow();
        expect(screen.getByText((_, el) => el?.textContent === `${MESSAGES.length} 条消息`)).toBeInTheDocument();
    });

    it('labels participants with localized agent names', () => {
        renderFlow();
        expect(screen.getAllByText('直播保障智能体').length).toBeGreaterThan(0);
        expect(screen.getAllByText('体验保障智能体').length).toBeGreaterThan(0);
    });

    it('falls back to the raw agent id for unknown participants', () => {
        renderFlow({
            messages: [{ at: 1, from: 'ghost', to: 'phantom', kind: 'info', text: { zh: '未知参与者' } }],
        });
        expect(screen.getByText('ghost')).toBeInTheDocument();
        expect(screen.getByText('phantom')).toBeInTheDocument();
        expect(screen.getByText('通知')).toBeInTheDocument();
    });

    it('inserts one separator per step change and numbers it from the step list', () => {
        const { container } = renderFlow();
        const separators = [...container.querySelectorAll('span')]
            .map((el) => el.textContent)
            .filter((t) => t && t.startsWith('步骤'));
        // the separator uses the step's full name (not the short one)
        expect(separators).toContain('步骤 03 · 直播质量核查');
        expect(separators).toContain('步骤 04 · 功率提升');
        // two adjacent messages share step ran-power → only one separator
        expect(separators.filter((t) => t.includes('功率提升'))).toHaveLength(1);
    });

    it('renders the A2A-T protocol styling and the negotiation type chip', () => {
        const { container } = renderFlow({
            messages: [{
                at: 3,
                from: 'ran',
                to: 'assurance',
                kind: 'a2at',
                text: { zh: '协商请求' },
                a2at: { type: 'NEGOTIATE_REQUEST' },
            }],
        });
        expect(screen.getByText('NEGOTIATE_REQUEST')).toBeInTheDocument();
        expect(screen.getByText('A2A-T')).toBeInTheDocument();
        expect(container.querySelector('.bg-violet-500')).toBeTruthy();
    });

    it('defaults the A2A-T type chip label', () => {
        renderFlow({
            messages: [{ at: 3, from: 'ran', to: 'assurance', kind: 'a2at', text: { zh: '协商' }, a2at: {} }],
        });
        expect(screen.getAllByText('A2A-T').length).toBeGreaterThan(1);
    });

    it('marks self-loop messages instead of drawing an arrow', () => {
        const { container } = renderFlow({
            messages: [{ at: 1, from: 'ran', to: 'ran', kind: 'info', text: { zh: '自环' } }],
        });
        expect(screen.getByText('SelfLoop')).toBeInTheDocument();
        expect(container.querySelectorAll('svg.lucide-move-right')).toHaveLength(0);
    });

    it('counts multimodal attachments', () => {
        renderFlow({ messages: [MESSAGES[0]] });
        expect(screen.getByText((_, el) => el?.textContent === '+5 个多模态附件')).toBeInTheDocument();
    });

    it('renders English labels', () => {
        renderFlow({ tr: trEn, pick: pickEn, messages: [MESSAGES[1]] });
        expect(screen.getByText('Message Flow · A2A-T')).toBeInTheDocument();
        expect(screen.getByText('1 messages')).toBeInTheDocument();
        expect(screen.getByText('CRM Agent')).toBeInTheDocument();
    });

    it('drops the separator for a step id that is not in the case definition', () => {
        renderFlow({
            messages: [{ at: 1, from: 'crm', to: 'ran', kind: 'info', step: 'not-a-step', text: { zh: '无步骤' } }],
        });
        expect(screen.queryByText(/步骤 /)).not.toBeInTheDocument();
    });
});
