// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** AgentLogView — the terminal log panel: line attribution to its primary
 *  agent, per-agent tabs, session-wide context lines, severity classes and the
 *  empty states for each driver mode. */
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import AgentLogView from '../../src/components/AgentLogView.jsx';
import { AGENTS, STEPS, pick, pickEn, tr, trEn } from '../utils.jsx';

const SENT_RAN = '[15:08:01] SENT session=s1 case=live [1/3] from=ran to=assurance kind=request msg_zh="功率请求" msg_en="power request"';
const RECV_ASSURANCE = '[15:08:02] RECV session=s1 case=live [2/3] to=assurance from=ran kind=request msg_zh="收到请求" msg_en="got request"';
const REPLY_RAN = '[15:08:03] REPLY session=s1 case=live [3/3] from=ran to=crm kind=response msg_zh="已处理" msg_en="done"';
const SESSION_START = 'SESSION START case=live pid=42';
const DONE_LINE = 'DONE delivered=9';
const FAIL_LINE = 'FAIL connect ECONNREFUSED';
const A2AT_LINE = '[15:08:04] channel kind=a2at payload=negotiation';
const LEGACY_MESSAGE = '[15:08:05] NEXT session=s1 message ran -> assurance delivered';
const LEGACY_PANEL = '[15:08:06] NEXT session=s1 panel route-map set';
const LEGACY_STEP = '[15:08:07] NEXT session=s1 step crm-intent -> active';
const LISTENING = 'mockAgent listening on :9010';
const RAW = 'raw line without a timestamp';

const LINES = [SENT_RAN, RECV_ASSURANCE, REPLY_RAN, SESSION_START, DONE_LINE, FAIL_LINE, A2AT_LINE, LEGACY_MESSAGE, LEGACY_PANEL, LEGACY_STEP, LISTENING, RAW];

const renderLog = (props = {}) => render(
    <AgentLogView
        tr={tr}
        pick={pick}
        agents={AGENTS}
        steps={STEPS}
        lines={LINES}
        driver="mockAgent"
        running
        {...props}
    />,
);

describe('AgentLogView', () => {
    it('shows the service source badge and the visible line count', () => {
        renderLog();
        expect(screen.getByText('Agent 日志')).toBeInTheDocument();
        expect(screen.getByText('服务日志')).toBeInTheDocument();
        expect(screen.getByText((_, el) => el?.textContent === `${LINES.length} 行`)).toBeInTheDocument();
    });

    it('hides the service badge for the pure-demo driver', () => {
        renderLog({ driver: 'script', running: false });
        expect(screen.queryByText('服务日志')).not.toBeInTheDocument();
        expect(screen.getByText('切换 Agent 执行模式可拉取真实服务日志')).toBeInTheDocument();
    });

    it('renders one tab per agent plus 全部', () => {
        renderLog();
        expect(screen.getByRole('button', { name: /全部/ })).toBeInTheDocument();
        for (const agent of AGENTS) {
            expect(screen.getByRole('button', { name: new RegExp(pick(agent.name)) })).toBeInTheDocument();
        }
        expect(screen.getByText('GET /mockagent/logs · live 1s poll')).toBeInTheDocument();
    });

    it('formats SENT / REPLY / RECV lines with the message text', () => {
        const { container } = renderLog();
        const text = container.textContent;
        expect(text).toContain('发送');
        expect(text).toContain('回复');
        expect(text).toContain('收到');
        expect(text).toContain('「功率请求」');
        expect(text).toContain('「收到请求」');
        expect(text).toContain('「已处理」');
        // sender dot + receiver dot per line
        expect(container.querySelectorAll('.rounded-full.w-2.h-2').length).toBeGreaterThanOrEqual(6);
    });

    it('formats legacy message / step / panel lines', () => {
        const { container } = renderLog();
        const text = container.textContent;
        expect(text).toContain('delivered');
        expect(text).toContain('crm-intent');
        expect(text).toContain('route-map set');
        expect(text).toContain(RAW);
    });

    it('colors lines by severity and protocol', () => {
        const { container } = renderLog();
        expect(container.querySelector('.text-emerald-400')).toBeTruthy();   // SESSION START
        expect(container.querySelector('.text-rose-400')).toBeTruthy();      // FAIL
        expect(container.querySelector('.text-violet-300')).toBeTruthy();    // kind=a2at
        expect(container.querySelector('.text-sky-300')).toBeTruthy();       // RECV
        expect(container.querySelector('.text-cyan-300')).toBeTruthy();      // NEXT panel
        expect(container.querySelector('.text-zinc-500')).toBeTruthy();      // listening on
    });

    it('filters to the lines of the selected agent, keeping session context', async () => {
        const { container } = renderLog();
        await userEvent.click(screen.getByRole('button', { name: /RAN 智能体/ }));

        // SENT + REPLY authored by ran, the legacy message from ran, plus every
        // session-context line; assurance's RECV is filtered out
        expect(screen.getByText((_, el) => el?.textContent === '7 行')).toBeInTheDocument();
        expect(container.textContent).not.toContain('收到请求');
        expect(container.textContent).toContain('已处理');
    });

    it('attributes the legacy step line to the step owner', async () => {
        renderLog();
        await userEvent.click(screen.getByRole('button', { name: /CRM 智能体/ }));
        expect(screen.getByText('crm-intent')).toBeInTheDocument();
    });

    it('drops the lead dot inside a per-agent tab', async () => {
        const { container } = renderLog();
        const leadDots = () => container.querySelectorAll('.rounded-full.w-2.h-2').length;
        const all = leadDots();
        await userEvent.click(screen.getByRole('button', { name: /RAN 智能体/ }));
        expect(leadDots()).toBeLessThan(all);
    });

    it('returns to the 全部 tab after filtering', async () => {
        renderLog();
        await userEvent.click(screen.getByRole('button', { name: /RAN 智能体/ }));
        expect(screen.getByText((_, el) => el?.textContent === '7 行')).toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', { name: /全部/ }));
        expect(screen.getByText((_, el) => el?.textContent === `${LINES.length} 行`)).toBeInTheDocument();
    });

    it('reports an empty agent tab', async () => {
        renderLog({ lines: [SENT_RAN] });
        await userEvent.click(screen.getByRole('button', { name: /体验保障智能体/ }));
        expect(screen.getByText('该智能体暂无日志行')).toBeInTheDocument();
    });

    it('explains the empty panel for both drivers', () => {
        const mock = renderLog({ lines: [] });
        expect(screen.getByText('等待 Agent 运行…')).toBeInTheDocument();
        mock.unmount();

        renderLog({ lines: [], driver: 'script' });
        expect(screen.getByText('纯 Demo 回放 · 未拉起 Agent 服务，无日志')).toBeInTheDocument();
    });

    it('falls back to 全部 when the selected agent is not part of the case', async () => {
        const { rerender } = renderLog();
        await userEvent.click(screen.getByRole('button', { name: /RAN 智能体/ }));

        rerender(
            <AgentLogView
                tr={tr}
                pick={pick}
                agents={AGENTS.filter((a) => a.id !== 'ran')}
                steps={STEPS}
                lines={LINES}
                driver="mockAgent"
                running
            />,
        );

        expect(screen.getByText((_, el) => el?.textContent === `${LINES.length} 行`)).toBeInTheDocument();
    });

    it('renders English labels', () => {
        renderLog({ tr: trEn, pick: pickEn });
        expect(screen.getByText('Agent Logs')).toBeInTheDocument();
        expect(screen.getByText('SERVICE')).toBeInTheDocument();
        expect(screen.getByText('All')).toBeInTheDocument();
        expect(screen.getAllByText((_, el) => el?.textContent === 'send ').length).toBeGreaterThanOrEqual(1);
    });

    it('handles a case without agents or steps', async () => {
        renderLog({ agents: [], steps: [], lines: [SENT_RAN, SESSION_START] });
        expect(screen.getByRole('button', { name: /全部/ })).toBeInTheDocument();
        expect(screen.getByText('2 行')).toBeInTheDocument();
    });
});
