// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/** HistorySidebar — collapsed rail / expanded list, the pinned live run and
 *  the replay entries of every scenario. */
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import HistorySidebar from '../../src/components/HistorySidebar.jsx';
import { pick, pickEn, tr, trEn } from '../utils.jsx';

const HISTORY = [
    {
        id: 'run-1',
        caseId: 'live-assurance',
        caseTitle: { zh: '赛事保障', en: 'Event assurance' },
        title: { zh: '人机交互 · 马拉松', en: 'Interaction · Marathon' },
        result: 'success',
        mode: 'agent',
        time: '12-10 07:00',
        duration: '3m 12s',
        req: { zh: '需求', en: 'request' },
    },
    {
        id: 'run-2',
        caseId: 'net-optimize',
        caseTitle: { zh: '节能优化', en: 'Energy' },
        title: { zh: '人机交互 · 节能', en: 'Interaction · Energy' },
        result: 'partial',
        mode: 'demo',
        time: '12-09 19:00',
        duration: '1m 02s',
    },
    {
        id: 'run-3',
        caseId: 'net-optimize',
        title: { zh: '人机交互 · 其它', en: 'Interaction · Other' },
        time: '12-08 09:00',
        duration: '0m 40s',
    },
];

const live = { progressPct: 42, clockLabel: '01:23', completed: false, running: true };

const renderSidebar = (props = {}) => render(
    <HistorySidebar
        tr={tr}
        pick={pick}
        caseData={null}
        driver="mockAgent"
        live={live}
        historyAll={HISTORY}
        activeCaseId="live-assurance"
        onOpenCase={vi.fn()}
        onOpenEntry={vi.fn()}
        collapsed={false}
        onToggle={vi.fn()}
        {...props}
    />,
);

describe('HistorySidebar', () => {
    it('renders the collapsed rail with the history count and a toggle', async () => {
        const onToggle = vi.fn();
        renderSidebar({ collapsed: true, onToggle });

        expect(screen.getByTitle('展开历史记录')).toBeInTheDocument();
        expect(screen.getByText('交互历史')).toBeInTheDocument();
        expect(screen.getByText('3')).toBeInTheDocument();

        await userEvent.click(screen.getByTitle('展开历史记录'));
        expect(onToggle).toHaveBeenCalledTimes(1);
    });

    it('renders the expanded header with a collapse control', async () => {
        const onToggle = vi.fn();
        renderSidebar({ onToggle });

        expect(screen.queryByText('History')).not.toBeInTheDocument();
        expect(screen.getByText('交互历史')).toBeInTheDocument();
        await userEvent.click(screen.getByTitle('收起历史记录'));
        expect(onToggle).toHaveBeenCalledTimes(1);
    });

    it('pins the live run with its clock, progress and driver mode', () => {
        renderSidebar();
        expect(screen.getByText('当前演示回放')).toBeInTheDocument();
        expect(screen.getAllByText('Agent 执行').length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText('进行中')).toBeInTheDocument();
        expect(screen.getByText('01:23')).toBeInTheDocument();
        expect(screen.getByText('42%')).toBeInTheDocument();
    });

    it('shows a completed run instead of LIVE', () => {
        renderSidebar({
            driver: 'script',
            live: { progressPct: 100, clockLabel: '02:00', completed: true, running: false },
        });
        expect(screen.getByText('完成')).toBeInTheDocument();
        expect(screen.getAllByText('Demo 回放')).toHaveLength(3);
        expect(screen.getByText('100%')).toBeInTheDocument();
    });

    it('falls back to a zeroed live card when no live state is passed', () => {
        renderSidebar({ live: undefined });
        expect(screen.getByText('00:00')).toBeInTheDocument();
        expect(screen.getByText('0%')).toBeInTheDocument();
    });

    it('lists every replay entry with its mode badge and timings', () => {
        renderSidebar();
        expect(screen.getByText('人机交互 · 马拉松')).toBeInTheDocument();
        expect(screen.getByText('人机交互 · 节能')).toBeInTheDocument();
        expect(screen.getByText('人机交互 · 其它')).toBeInTheDocument();
        expect(screen.getByText('12-10 07:00')).toBeInTheDocument();
        expect(screen.getByText('3m 12s')).toBeInTheDocument();
        // agent mode badge appears for the first entry only
        expect(screen.getAllByText('Agent 执行')).toHaveLength(2); // header + entry
    });

    it('opens an entry on click so the intent re-runs', async () => {
        const onOpenEntry = vi.fn();
        renderSidebar({ onOpenEntry });

        await userEvent.click(screen.getByText('人机交互 · 节能'));
        expect(onOpenEntry).toHaveBeenCalledWith(HISTORY[1]);
    });

    it('falls back to switching the scenario when no entry handler exists', async () => {
        const onOpenCase = vi.fn();
        renderSidebar({ onOpenEntry: undefined, onOpenCase });

        await userEvent.click(screen.getByText('人机交互 · 其它'));
        expect(onOpenCase).toHaveBeenCalledWith('net-optimize');
    });

    it('marks the active scenario entry', () => {
        const { container } = renderSidebar();
        const cards = [...container.querySelectorAll('.cursor-pointer')];
        expect(cards[0].className).toContain('border-blue-300');
        expect(cards[1].className).toContain('border-zinc-200');
    });

    it('renders English labels and falls back to the default result badge', () => {
        renderSidebar({ tr: trEn, pick: pickEn });
        expect(screen.getByText('Current replay')).toBeInTheDocument();
        expect(screen.getByText('LIVE')).toBeInTheDocument();
        expect(screen.getByText('Replays of every interaction intent: click an entry to replay its full interaction (dialog → orchestration → execution → summary).'))
            .toBeInTheDocument();
    });

    it('handles an empty history', () => {
        renderSidebar({ historyAll: [], collapsed: true });
        expect(screen.getByText('0')).toBeInTheDocument();
        expect(screen.queryByText('人机交互 · 马拉松')).not.toBeInTheDocument();
    });
});
