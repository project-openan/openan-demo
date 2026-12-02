// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** ConversationStream — the agent interaction stream in both layouts:
 *  'stream' (chronological) and 'byAgent' (one lane per agent with CRM
 *  assembly gating). Covers message rendering (kinds, A2A-T cards, intent
 *  envelopes, multimodal attachments, auth footers), grouping and scrolling. */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ConversationStream from '../../src/components/ConversationStream.jsx';
import {
    AGENTS,
    KPI_ATTACHMENT,
    LIST_ATTACHMENT,
    MESSAGES,
    SPARK_ATTACHMENT,
    TABLE_ATTACHMENT,
    pick,
    pickEn,
    tr,
    trEn,
} from '../utils.jsx';

const IMAGE_ATTACHMENT = {
    type: 'image',
    src: '/shot.png',
    caption: { zh: '现场截图', en: 'Site screenshot' },
};

const renderStream = (props = {}) => render(
    <ConversationStream
        tr={tr}
        pick={pick}
        agents={AGENTS}
        messages={MESSAGES}
        tSec={65}
        layout={{}}
        activeAgent="crm"
        authDecisions={{}}
        awaitingCustomer={false}
        {...props}
    />,
);

describe('ConversationStream — header', () => {
    it('shows the title, the message count and the virtual clock', () => {
        renderStream();
        expect(screen.getByText('智能体交互')).toBeInTheDocument();
        expect(screen.getByText(String(MESSAGES.length))).toBeInTheDocument();
        expect(screen.getByText('01:05')).toBeInTheDocument();
    });

    it('renders English chrome', () => {
        renderStream({ tr: trEn, pick: pickEn });
        expect(screen.getByText('Interactions')).toBeInTheDocument();
    });
});

describe('ConversationStream — stream layout', () => {
    it('shows the replay hint before the first message', () => {
        renderStream({ messages: [] });
        expect(screen.getByText('回放即将开始…')).toBeInTheDocument();
    });

    it('asks for the customer request when a CRM-gated case is waiting', () => {
        renderStream({ messages: [], awaitingCustomer: true });
        expect(screen.getByText('等待客户在「人机对话」页签提交需求…')).toBeInTheDocument();
    });

    it('falls back to the replay hint when no CRM agent is in the team', () => {
        renderStream({ messages: [], awaitingCustomer: true, agents: AGENTS.filter((a) => a.id !== 'crm') });
        expect(screen.getByText('回放即将开始…')).toBeInTheDocument();
    });

    it('renders every message with its kind badge, id and clock', () => {
        renderStream();
        expect(screen.getAllByText('A2A-T').length).toBeGreaterThan(0);
        expect(screen.getByText('msg-001')).toBeInTheDocument();
        expect(screen.getByText('msg-008')).toBeInTheDocument();
        expect(screen.getByText('00:01')).toBeInTheDocument();
        expect(screen.getByText('请求')).toBeInTheDocument();
        expect(screen.getAllByText('通知').length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText('告警')).toBeInTheDocument();
    });

    it('labels messages from an unknown kind as info', () => {
        renderStream({
            messages: [{ at: 1, from: 'crm', to: 'ran', kind: 'mystery', text: { zh: '未知类型' } }],
        });
        expect(screen.getByText('通知')).toBeInTheDocument();
    });

    it('shows the generated / degraded / fallback chips', () => {
        renderStream();
        // generated + degraded message: only the degraded chip is shown
        expect(screen.queryByText(/Agent 生成/)).not.toBeInTheDocument();
        expect(screen.getByText((_, el) => el?.textContent === '↓ 已降级·数据集')).toBeInTheDocument();
        expect(screen.getByText((_, el) => el?.textContent === '↩ 剧本回退')).toBeInTheDocument();
    });

    it('shows the generated chip for a live reply that was not degraded', () => {
        renderStream({
            messages: [{ at: 1, from: 'ran', to: 'crm', kind: 'response', generated: true, text: { zh: '实时生成' } }],
        });
        expect(screen.getByText((_, el) => el?.textContent === '✦ Agent 生成')).toBeInTheDocument();
    });

    it('keeps an unknown mode key readable in the degraded chip', () => {
        renderStream({
            messages: [{
                at: 1, from: 'ran', to: 'crm', kind: 'response', degraded: true,
                modeInfo: { used: 'turbo', fallback: 'nope' }, text: { zh: '降级' },
            }],
        });
        expect(screen.getByText((_, el) => el?.textContent === '↓ 已降级·turbo')).toBeInTheDocument();
    });

    it('shows the step tag and the from→to envelope', () => {
        renderStream();
        expect(screen.getByText('live-check')).toBeInTheDocument();
        expect(screen.getAllByText('FROM').length).toBe(MESSAGES.length);
        expect(screen.getAllByText('TO').length).toBe(MESSAGES.length);
    });

    it('marks self-loop messages', () => {
        renderStream();
        // two fixture messages are sent by an agent to itself
        expect(screen.getAllByText('SelfLoop')).toHaveLength(2);
    });

    it('falls back to the raw id for an unknown participant', () => {
        renderStream({ messages: [{ at: 1, from: 'ghost', to: 'phantom', kind: 'info', text: { zh: '未知' } }] });
        expect(screen.getByText('ghost')).toBeInTheDocument();
        expect(screen.getByText('phantom')).toBeInTheDocument();
        // missing recipient → falls back to the sender id
        renderStream({ messages: [{ at: 1, from: 'ghost', kind: 'info', text: { zh: '无收件人' } }] });
        expect(screen.getAllByText('ghost').length).toBe(3);
    });
});

describe('ConversationStream — message payloads', () => {
    it('renders the A2A-T envelope with clauses and the accepted decision', () => {
        const { container } = renderStream();
        expect(screen.getByText('NEGOTIATE_REQUEST')).toBeInTheDocument();
        expect(screen.getByText('ACCEPTED')).toBeInTheDocument();
        expect(screen.getByText('协商标的')).toBeInTheDocument();
        expect(screen.getByText('Cell-3 节能任务')).toBeInTheDocument();
        expect(container.querySelector('.text-violet-700')).toBeTruthy();
    });

    it('renders a pending-evaluation hint for a request without clauses', () => {
        renderStream({
            messages: [{
                at: 1, from: 'ran', to: 'assurance', kind: 'a2at', text: { zh: '协商' },
                a2at: { verb: 'NEGOTIATE_REQUEST' },
            }],
        });
        expect(screen.getByText('awaiting counter-party evaluation…')).toBeInTheDocument();
    });

    it('defaults the verb when the envelope omits it', () => {
        renderStream({
            messages: [{ at: 1, from: 'ran', to: 'assurance', kind: 'a2at', text: { zh: '协商' }, a2at: {} }],
        });
        expect(screen.getByText('MESSAGE')).toBeInTheDocument();
    });

    it('marks a non-accepted decision with the amber chip', () => {
        const { container } = renderStream({
            messages: [{
                at: 1, from: 'ran', to: 'assurance', kind: 'a2at', text: { zh: '拒绝' },
                a2at: { verb: 'NEGOTIATE_RESULT', decision: 'REJECTED' },
            }],
        });
        expect(screen.getByText('REJECTED')).toBeInTheDocument();
        expect(container.querySelector('.text-amber-700')).toBeTruthy();
    });

    it('renders the customer intent envelope with its request id', () => {
        renderStream();
        expect(screen.getByText('客户意图')).toBeInTheDocument();
        expect(screen.getByText('REQ-2026-1234')).toBeInTheDocument();
        expect(screen.getByText('赛事保障需求')).toBeInTheDocument();
    });

    it('renders every multimodal attachment type', () => {
        const { container } = renderStream({
            messages: [{
                at: 1,
                from: 'ran',
                to: 'crm',
                kind: 'info',
                text: { zh: '附件' },
                attachments: [KPI_ATTACHMENT, TABLE_ATTACHMENT, SPARK_ATTACHMENT, IMAGE_ATTACHMENT, LIST_ATTACHMENT, { type: 'mystery' }],
            }],
        });

        // kpi tiles with trend arrows
        expect(screen.getByText('现场观众')).toBeInTheDocument();
        expect(screen.getByText('5.2万')).toBeInTheDocument();
        expect(screen.getByText('▲')).toBeInTheDocument();
        expect(screen.getByText('▼')).toBeInTheDocument();
        expect(screen.getByText('–')).toBeInTheDocument();
        // table
        expect(screen.getByText('小区指标')).toBeInTheDocument();
        expect(screen.getByText('Cell-1')).toBeInTheDocument();
        // sparkline (series with a single point is skipped)
        expect(container.querySelectorAll('polyline')).toHaveLength(1);
        expect(screen.getByText('上行')).toBeInTheDocument();
        expect(screen.getByText('70%')).toBeInTheDocument();
        // image + caption
        expect(screen.getByAltText('现场截图')).toBeInTheDocument();
        // list
        expect(screen.getByText('策略已下发')).toBeInTheDocument();
    });

    it('renders the authorization footer in all three states', () => {
        const auth = {
            at: 5, from: 'crm', to: 'ran', kind: 'alert', text: { zh: '授权' },
            auth: { required: true },
        };
        const view = renderStream({ messages: [auth], authDecisions: {} });
        expect(screen.getByText('配置变更待授权…请在弹窗中审批')).toBeInTheDocument();
        view.unmount();

        const approved = renderStream({ messages: [auth], authDecisions: { 0: 'approved' } });
        expect(screen.getByText('配置变更已授权执行')).toBeInTheDocument();
        approved.unmount();

        renderStream({ messages: [auth], authDecisions: { 0: 'rejected' } });
        expect(screen.getByText('已拒绝：维持现网配置')).toBeInTheDocument();
    });

    it('keeps only the newest message fully opaque', () => {
        const { container } = renderStream();
        const cards = [...container.querySelectorAll('.ss-fade-up')];
        expect(cards.at(-1).className).toContain('opacity-100');
        expect(cards[0].className).toContain('opacity-90');
    });
});

describe('ConversationStream — scroll handling', () => {
    const scrollBox = (container) => container.querySelector('.overflow-y-auto');

    it('sticks to the bottom while the user is at the bottom', () => {
        const { container, rerender } = renderStream({ messages: MESSAGES.slice(0, 1) });
        const box = scrollBox(container);
        Object.defineProperty(box, 'scrollHeight', { value: 600, configurable: true });
        Object.defineProperty(box, 'clientHeight', { value: 100, configurable: true });
        box.scrollTop = 500; // at the bottom

        fireEvent.scroll(box);

        rerender(
            <ConversationStream
                tr={tr} pick={pick} agents={AGENTS} messages={MESSAGES.slice(0, 2)} tSec={10}
                layout={{}} activeAgent="crm" authDecisions={{}} awaitingCustomer={false}
            />,
        );
        expect(box.scrollTop).toBe(600);
    });

    it('stops auto-scrolling after the user scrolls up', () => {
        const { container, rerender } = renderStream({ messages: MESSAGES.slice(0, 1) });
        const box = scrollBox(container);
        Object.defineProperty(box, 'scrollHeight', { value: 600, configurable: true });
        Object.defineProperty(box, 'clientHeight', { value: 100, configurable: true });
        box.scrollTop = 10; // far from the bottom

        fireEvent.scroll(box);
        box.scrollTop = 10;

        rerender(
            <ConversationStream
                tr={tr} pick={pick} agents={AGENTS} messages={MESSAGES.slice(0, 2)} tSec={10}
                layout={{}} activeAgent="crm" authDecisions={{}} awaitingCustomer={false}
            />,
        );
        expect(box.scrollTop).toBe(10);
    });
});

describe('ConversationStream — byAgent layout', () => {
    const byAgent = { conversation: 'byAgent' };

    it('renders one lane per agent with its message count', () => {
        const { container } = renderStream({ layout: byAgent });
        expect(screen.getAllByText('直播保障智能体').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('体验保障智能体').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('RAN 智能体').length).toBeGreaterThanOrEqual(1);
        // 8 messages across 4 lanes
        expect(container.querySelectorAll('.ss-fade-up')).toHaveLength(MESSAGES.length);
    });

    it('adds a trailing lane for a sender outside the team so nothing is dropped', () => {
        renderStream({
            layout: byAgent,
            messages: [{ at: 1, from: 'ghost', to: 'crm', kind: 'info', text: { zh: '外部消息' } }],
        });
        expect(screen.getByText('ghost')).toBeInTheDocument();
        expect(screen.getByText('外部消息')).toBeInTheDocument();
    });

    it('marks the speaking lane as LIVE and dims assembling agents', () => {
        renderStream({ layout: byAgent, activeAgent: 'ran', messages: MESSAGES.slice(0, 2) });
        expect(screen.getByText('交互中')).toBeInTheDocument();
        // assurance has not been announced by the CRM agent yet
        expect(screen.getAllByText('待组建').length).toBeGreaterThanOrEqual(1);
    });

    it('lights up lanes as soon as the CRM agent announces them', () => {
        renderStream({
            layout: byAgent,
            activeAgent: 'assurance',
            messages: [{
                at: 1, from: 'crm', to: 'ran', kind: 'info',
                assembles: ['live-streaming', 'assurance', 'ran'], text: { zh: '已加入' },
            }],
        });
        expect(screen.queryByText('待组建')).not.toBeInTheDocument();
    });

    it('explains the empty lanes for the three waiting reasons', () => {
        renderStream({ layout: byAgent, messages: [], awaitingCustomer: true, activeAgent: null });
        expect(screen.getByText('等待客户在「人机对话」页签提交需求…')).toBeInTheDocument();
        expect(screen.getAllByText('等待 CRM 组建接入…').length).toBeGreaterThan(0);
    });

    it('shows the idle hint once the team is assembled', () => {
        renderStream({
            layout: byAgent,
            messages: [{ at: 1, from: 'crm', to: 'ran', kind: 'info', assembles: ['live-streaming', 'assurance', 'ran'], text: { zh: '组建完成' } }],
            awaitingCustomer: false,
        });
        expect(screen.getAllByText('暂无输出').length).toBeGreaterThan(0);
    });

    it('drops the from chip but keeps the to chip inside a lane', () => {
        renderStream({ layout: byAgent });
        expect(screen.queryByText('FROM')).not.toBeInTheDocument();
        expect(screen.getAllByText('TO').length).toBe(MESSAGES.length);
    });

    it('passthrough: empty byAgent case without CRM shows the replay hint', () => {
        renderStream({ layout: byAgent, messages: [], agents: AGENTS.filter((a) => a.id !== 'crm'), awaitingCustomer: true });
        expect(screen.getByText('回放即将开始…')).toBeInTheDocument();
    });

    it('tracks per-lane scroll stickiness', () => {
        const { container } = renderStream({ layout: byAgent });
        const lanes = [...container.querySelectorAll('.overflow-y-auto')];
        expect(lanes.length).toBe(AGENTS.length);

        const lane = lanes[0];
        Object.defineProperty(lane, 'scrollHeight', { value: 400, configurable: true });
        Object.defineProperty(lane, 'clientHeight', { value: 80, configurable: true });
        lane.scrollTop = 10; // scrolled up → not sticky
        fireEvent.scroll(lane);
        expect(lane.scrollTop).toBe(10);
    });
});
