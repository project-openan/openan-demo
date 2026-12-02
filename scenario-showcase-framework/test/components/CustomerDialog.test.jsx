// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** CustomerDialog — 人机对话: the CRM greeting, the customer's own bubbles, the
 *  authorization / orchestration / summary cards and the intent submit flow. */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import CustomerDialog, { INTENT_OPTIONS } from '../../src/components/CustomerDialog.jsx';
import { pick, pickEn, tr, trEn } from '../utils.jsx';

const AUTH_MESSAGE = {
    at: 4.2,
    from: 'crm',
    to: 'ran',
    kind: 'alert',
    text: { zh: '配置变更授权请求', en: 'Authorization request' },
    auth: {
        required: true,
        source: 'SLA-ES-019',
        via: { zh: 'A2A-T', en: 'A2A-T' },
        title: { zh: '关闭 50% 节能任务', en: 'Close energy tasks' },
        why: { zh: '赛事保障优先', en: 'Event assurance first' },
        action: { zh: '关闭节能任务', en: 'Close energy tasks' },
        changes: [{ label: { zh: '节能率', en: 'Energy saving' }, from: '31%', to: '18%' }],
        impact: { zh: '能耗上升', en: 'Energy cost up' },
    },
};

const ORCH_MESSAGE = {
    at: 5,
    from: 'crm',
    to: 'crm',
    kind: 'info',
    text: { zh: '编排计划', en: 'Plan' },
    orchestration: {
        title: { zh: '保障编排', en: 'Orchestration' },
        agents: { zh: '3 个智能体', en: '3 agents' },
        steps: [
            { name: { zh: '核查', en: 'Check' }, agent: { zh: '直播', en: 'Live' } },
            { name: { zh: '功率', en: 'Power' }, agent: { zh: 'RAN', en: 'RAN' } },
        ],
    },
};

const SUMMARY_MESSAGE = {
    at: 6,
    from: 'crm',
    to: 'live-streaming',
    kind: 'response',
    text: { zh: '保障完成', en: 'Done' },
    summary: {
        title: { zh: '保障总结', en: 'Summary' },
        rows: [{ label: { zh: '结论', en: 'Result' }, value: { zh: '体验恢复', en: 'Restored' } }],
        close: { zh: '感谢使用', en: 'Thanks' },
    },
};

const PLAIN_MESSAGE = {
    at: 2,
    from: 'crm',
    to: 'live-streaming',
    kind: 'info',
    text: { zh: '正在解析意图', en: 'Parsing intent' },
    intent: { reqId: 'REQ-2026-1234', text: { zh: '赛事保障需求', en: 'Event request' } },
};

const MESSAGES = [PLAIN_MESSAGE, AUTH_MESSAGE, ORCH_MESSAGE, SUMMARY_MESSAGE];

const renderDialog = (props = {}) => render(
    <CustomerDialog
        tr={tr}
        pick={pick}
        messages={MESSAGES}
        awaitingCustomer
        customerText=""
        onSubmitCustomer={vi.fn()}
        authDecisions={{}}
        authIdx={-1}
        onDecideAuth={vi.fn()}
        orchState="none"
        onConfirmOrchestration={vi.fn()}
        tSec={75}
        {...props}
    />,
);

describe('CustomerDialog — chrome', () => {
    it('renders the header badge, the status chip and the clock', () => {
        renderDialog();
        expect(screen.getByText('人机对话')).toBeInTheDocument();
        expect(screen.getAllByText('CRM智能体').length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText('等待需求输入')).toBeInTheDocument();
        expect(screen.getByText('01:15')).toBeInTheDocument();
    });

    it('switches the status chip to the authorization state', () => {
        renderDialog({ authIdx: 1, awaitingCustomer: false });
        expect(screen.getByText('待授权确认')).toBeInTheDocument();
        expect(screen.getByText('待授权确认').className).toContain('text-amber-600');
    });

    it('falls back to the "team working" status chip', () => {
        renderDialog({ awaitingCustomer: false });
        expect(screen.getByText('需求已对齐 · 团队处理中')).toBeInTheDocument();
        expect(screen.getByText('需求已对齐 · 团队处理中').className).toContain('text-zinc-500');
    });

    it('renders English chrome', () => {
        renderDialog({ tr: trEn, pick: pickEn });
        expect(screen.getByText('Human-Machine Dialog')).toBeInTheDocument();
        expect(screen.getAllByText('CRM Agent').length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText('awaiting request')).toBeInTheDocument();
    });
});

describe('CustomerDialog — bubbles and cards', () => {
    it('always opens with the CRM greeting', () => {
        renderDialog({ messages: [] });
        expect(screen.getByText(/您好，我是 CRM 智能体/)).toBeInTheDocument();
    });

    it('echoes the submitted requirement as the customer bubble', () => {
        renderDialog({ customerText: '赛事保障需求文本' });
        expect(screen.getByText('赛事保障需求文本')).toBeInTheDocument();
        expect(screen.getByText('admin')).toBeInTheDocument();
    });

    it('renders the intent envelope of a CRM message', () => {
        renderDialog();
        expect(screen.getByText('客户意图')).toBeInTheDocument();
        expect(screen.getByText('REQ-2026-1234')).toBeInTheDocument();
    });

    it('skips messages the customer is not part of', () => {
        renderDialog({
            messages: [{ at: 1, from: 'ran', to: 'assurance', kind: 'request', text: { zh: '内部消息' } }],
        });
        expect(screen.queryByText('内部消息')).not.toBeInTheDocument();
    });

    it('still shows a non-CRM message that carries an authorization request', () => {
        renderDialog({
            messages: [{ ...AUTH_MESSAGE, from: 'ran' }],
            authIdx: 0,
        });
        expect(screen.getByText('配置变更授权请求')).toBeInTheDocument();
    });

    it('renders the summary card rows and closing note', () => {
        renderDialog();
        expect(screen.getByText('保障总结')).toBeInTheDocument();
        expect(screen.getByText('结论')).toBeInTheDocument();
        expect(screen.getByText('体验恢复')).toBeInTheDocument();
        expect(screen.getByText('感谢使用')).toBeInTheDocument();
    });

    it('renders the orchestration plan with its numbered steps', () => {
        renderDialog({ orchState: 'pending' });
        expect(screen.getByText('保障编排')).toBeInTheDocument();
        expect(screen.getByText('3 个智能体')).toBeInTheDocument();
        expect(screen.getByText('核查')).toBeInTheDocument();
        expect(screen.getByText('1')).toBeInTheDocument();
        expect(screen.getByText('2')).toBeInTheDocument();
    });
});

describe('CustomerDialog — orchestration gate', () => {
    it('asks the customer to confirm while execution is paused', () => {
        renderDialog({ orchState: 'pending' });
        expect(screen.getByText('执行已暂停，等待您确认编排…')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /确认执行/ })).toBeInTheDocument();
    });

    it('reports the confirmed state and hides the button', () => {
        renderDialog({ orchState: 'confirmed' });
        expect(screen.getByText('编排已确认 · 执行已启动')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /确认执行/ })).not.toBeInTheDocument();
    });

    it('hides the confirmation prompt while the gate is still none', () => {
        renderDialog({ orchState: 'none' });
        expect(screen.queryByText('执行已暂停，等待您确认编排…')).not.toBeInTheDocument();
        expect(screen.queryByText('编排已确认 · 执行已启动')).not.toBeInTheDocument();
    });

    it('forwards the confirmation', async () => {
        const onConfirmOrchestration = vi.fn();
        renderDialog({ orchState: 'pending', onConfirmOrchestration });

        await userEvent.click(screen.getByRole('button', { name: /确认执行/ }));
        expect(onConfirmOrchestration).toHaveBeenCalledTimes(1);
    });
});

describe('CustomerDialog — authorization cards', () => {
    it('shows both decision buttons while the decision is pending', () => {
        renderDialog({ authIdx: 1 });
        expect(screen.getByText('配置变更授权请求')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /拒绝/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /同意授权/ })).toBeInTheDocument();
        expect(screen.getByText('执行已暂停，等待您的授权决定…')).toBeInTheDocument();
    });

    it('renders the authorization details (source, via, why, action, changes, impact)', () => {
        renderDialog({ authIdx: 1 });
        expect(screen.getByText('SLA-ES-019')).toBeInTheDocument();
        expect(screen.getByText('A2A-T')).toBeInTheDocument();
        expect(screen.getByText('业务描述：')).toBeInTheDocument();
        expect(screen.getByText('授权动作：')).toBeInTheDocument();
        expect(screen.getByText('节能率')).toBeInTheDocument();
        expect(screen.getByText('31%')).toBeInTheDocument();
        expect(screen.getByText('18%')).toBeInTheDocument();
        expect(screen.getByText('可能的影响：')).toBeInTheDocument();
    });

    it('forwards both decisions with the message index', async () => {
        const onDecideAuth = vi.fn();
        renderDialog({ authIdx: 1, onDecideAuth });

        await userEvent.click(screen.getByRole('button', { name: /同意授权/ }));
        expect(onDecideAuth).toHaveBeenCalledWith(1, 'approved');

        await userEvent.click(screen.getByRole('button', { name: /拒绝/ }));
        expect(onDecideAuth).toHaveBeenCalledWith(1, 'rejected');
    });

    it('replaces the buttons with the approved outcome', () => {
        renderDialog({ authDecisions: { 1: 'approved' } });
        expect(screen.getByText('已授权执行')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /同意授权/ })).not.toBeInTheDocument();
        expect(screen.getByText('配置变更授权')).toBeInTheDocument();
    });

    it('replaces the buttons with the rejected outcome', () => {
        renderDialog({ authDecisions: { 1: 'rejected' } });
        expect(screen.getByText('已拒绝：维持现网配置')).toBeInTheDocument();
        expect(screen.getByText('配置变更授权')).toBeInTheDocument();
    });
});

describe('CustomerDialog — intent input', () => {
    it('disables the picker and the send button while the requirement is aligned', () => {
        renderDialog({ awaitingCustomer: false });
        expect(screen.getByRole('combobox')).toBeDisabled();
        expect(screen.getByRole('button', { name: /发送/ })).toBeDisabled();
        expect(screen.getByText('需求已对齐 — 切换「智能体群组」页签查看团队执行进度')).toBeInTheDocument();
    });

    it('submits the first preset intent in the UI language', async () => {
        const onSubmitCustomer = vi.fn();
        renderDialog({ onSubmitCustomer });

        await userEvent.click(screen.getByRole('button', { name: /发送/ }));

        expect(onSubmitCustomer).toHaveBeenCalledWith(INTENT_OPTIONS[0].zh);
    });

    it('submits the English text when the UI language is English', async () => {
        const onSubmitCustomer = vi.fn();
        renderDialog({ onSubmitCustomer, tr: trEn, pick: pickEn });

        await userEvent.click(screen.getByRole('button', { name: /Send/ }));

        expect(onSubmitCustomer).toHaveBeenCalledWith(INTENT_OPTIONS[0].en);
    });

    it('submits the intent the customer picked', async () => {
        const onSubmitCustomer = vi.fn();
        renderDialog({ onSubmitCustomer });

        await userEvent.selectOptions(screen.getByRole('combobox'), INTENT_OPTIONS[2].zh);
        await userEvent.click(screen.getByRole('button', { name: /发送/ }));

        expect(onSubmitCustomer).toHaveBeenCalledWith(INTENT_OPTIONS[2].zh);
    });

    it('does nothing when the picker is empty', async () => {
        const onSubmitCustomer = vi.fn();
        renderDialog({ onSubmitCustomer, awaitingCustomer: false });

        await userEvent.click(screen.getByRole('button', { name: /发送/ }));
        expect(onSubmitCustomer).not.toHaveBeenCalled();
    });

    it('auto-scrolls to the newest message while the customer stays at the bottom', () => {
        const { container, rerender } = renderDialog({ messages: [PLAIN_MESSAGE] });
        const box = container.querySelector('.overflow-y-auto');
        Object.defineProperty(box, 'scrollHeight', { value: 500, configurable: true });
        Object.defineProperty(box, 'clientHeight', { value: 100, configurable: true });
        box.scrollTop = 400; // bottom
        fireEvent.scroll(box);

        rerender(
            <CustomerDialog
                tr={tr} pick={pick} messages={[...MESSAGES]} awaitingCustomer customerText=""
                onSubmitCustomer={vi.fn()} authDecisions={{}} authIdx={-1} onDecideAuth={vi.fn()}
                orchState="none" onConfirmOrchestration={vi.fn()} tSec={90}
            />,
        );
        expect(box.scrollTop).toBe(500);
    });

    it('stops following once the customer scrolled up', () => {
        const { container, rerender } = renderDialog({ messages: [PLAIN_MESSAGE] });
        const box = container.querySelector('.overflow-y-auto');
        Object.defineProperty(box, 'scrollHeight', { value: 500, configurable: true });
        Object.defineProperty(box, 'clientHeight', { value: 100, configurable: true });
        box.scrollTop = 0;
        fireEvent.scroll(box);

        rerender(
            <CustomerDialog
                tr={tr} pick={pick} messages={[...MESSAGES]} awaitingCustomer customerText=""
                onSubmitCustomer={vi.fn()} authDecisions={{}} authIdx={-1} onDecideAuth={vi.fn()}
                orchState="none" onConfirmOrchestration={vi.fn()} tSec={90}
            />,
        );
        expect(box.scrollTop).toBe(0);
    });
});
